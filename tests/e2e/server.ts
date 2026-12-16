/**
 * 端到端测试服务器：两个内存 Postgres（PGlite + pglite-socket），一个作应用库（套用 drizzle/ 迁移），
 * 一个作数据集库（db/dataset-schema.sql + 一张样例盘），然后以它们为 DATABASE_URL /
 * DATASET_DATABASE_URL 运行 `next start`。须在 `next build` 之后运行。
 * 应用库连接串写入 .e2e/db-url，供测试直接插入数据。
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { chartKey, encodeIds } from "../../lib/dataset/codec";
import { TOPIC_LABEL, type TopicKey } from "../../lib/ziwei/db-analysis";
import { SAMPLE_BIRTH, sampleTopicText } from "./helpers";

const APP_PORT = process.env.E2E_APP_PORT ?? "3210";

/** 数据集库：13 个方面各一段带方面名的文字，只收 1990-01-01 子时男这一张盘。 */
async function seedDataset(pg: PGlite): Promise<void> {
  await pg.exec(readFileSync(path.join(process.cwd(), "db", "dataset-schema.sql"), "utf8"));
  const key = chartKey(SAMPLE_BIRTH);
  if (key === null) throw new Error("sample chart is outside the dataset range");
  const topics = Object.keys(TOPIC_LABEL) as TopicKey[];
  for (const [i, topic] of topics.entries()) {
    const id = i + 1;
    await pg.query("insert into paragraphs (id, body) values ($1, $2)", [id, sampleTopicText(topic)]);
    await pg.query("insert into topic_texts (id, para_ids) values ($1, $2)", [id, encodeIds([id])]);
  }
  const cols = topics.join(", ");
  const params = topics.map((_, i) => `$${i + 2}`).join(", ");
  await pg.query(`insert into charts (chart_key, ${cols}) values ($1, ${params})`, [
    key,
    ...topics.map((_, i) => i + 1),
  ]);
}

async function listen(pg: PGlite): Promise<{ server: PGLiteSocketServer; url: string }> {
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1", maxConnections: 64 });
  await server.start();
  return { server, url: `postgres://postgres:postgres@${server.getServerConn()}/postgres` };
}

async function main() {
  const appPg = await PGlite.create();
  await migrate(drizzle(appPg), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  const datasetPg = await PGlite.create();
  await seedDataset(datasetPg);

  const app = await listen(appPg);
  const dataset = await listen(datasetPg);
  mkdirSync(".e2e", { recursive: true });
  writeFileSync(path.join(".e2e", "db-url"), app.url);
  console.log(`[e2e] app database at ${app.url}, dataset database at ${dataset.url}`);

  const next = spawn(path.join("node_modules", ".bin", "next"), ["start", "-p", APP_PORT], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: app.url, DATASET_DATABASE_URL: dataset.url },
  });

  const stopDbs = async () => {
    await app.server.stop().catch(() => {});
    await dataset.server.stop().catch(() => {});
    await appPg.close().catch(() => {});
    await datasetPg.close().catch(() => {});
  };
  const shutdown = async () => {
    next.kill("SIGTERM");
    await stopDbs();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  next.on("exit", (code) => {
    console.log(`[e2e] next exited with ${code}`);
    void stopDbs().finally(() => process.exit(code ?? 1));
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
