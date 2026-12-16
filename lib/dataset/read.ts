import { Pool } from "pg";
import type { BirthInfo } from "@/lib/ziwei/types";
import type { TopicKey } from "@/lib/ziwei/db-analysis";
import { chartKey, decodeIds, joinParagraphs } from "@/lib/dataset/codec";

export type DatasetQuery = (sql: string, params: unknown[]) => Promise<{ rows: any[] }>;

let pool: Pool | null = null;

/**
 * 数据集库查询函数；连接池在首次调用时建立。缺 DATASET_DATABASE_URL 时直接报错，
 * 不让 pg 静默回退到 PG* 环境变量或本机。
 */
export function getDatasetQuery(): DatasetQuery {
  if (!pool) {
    const url = process.env.DATASET_DATABASE_URL;
    if (!url) throw new Error("DATASET_DATABASE_URL is not set");
    pool = new Pool({ connectionString: url, max: 3 });
    // 数据集库同样是会自动挂起的 Neon 项目：空闲连接被断时池会发 'error'，没有监听会让整个进程崩溃。
    pool.on("error", (e) => console.error("dataset pool error", e.message));
  }
  const p = pool;
  return (sql, params) => p.query(sql, params as any[]);
}

export type TopicResult =
  | { found: true; text: string }
  | { found: false; reason: "out_of_range" | "not_found" };

// 列名来自 TopicKey 白名单，不会拼入用户输入
const TOPIC_COLUMNS: Record<TopicKey, true> = {
  overview: true, personality: true, love: true, career: true, wealth: true, health: true,
  family: true, children: true, move: true, friends: true, home: true, spirit: true, parents: true,
};

export async function readTopic(
  q: DatasetQuery,
  b: BirthInfo & { leapMonthPolicy?: string },
  topic: TopicKey,
): Promise<TopicResult> {
  if (!TOPIC_COLUMNS[topic]) return { found: false, reason: "not_found" };
  const key = chartKey(b);
  if (key === null) return { found: false, reason: "out_of_range" };
  if (b.leapMonthPolicy !== undefined && b.leapMonthPolicy !== "split") {
    return { found: false, reason: "not_found" };
  }
  const t = await q(
    `select t.para_ids from charts c join topic_texts t on t.id = c.${topic} where c.chart_key = $1`,
    [key],
  );
  if (t.rows.length === 0) return { found: false, reason: "not_found" };
  const ids = decodeIds(new Uint8Array(t.rows[0].para_ids));
  if (ids.length === 0) return { found: true, text: "" };
  const p = await q("select id, body from paragraphs where id = any($1)", [ids]);
  const body = new Map<number, string>(p.rows.map((r) => [Number(r.id), String(r.body)]));
  const parts: string[] = [];
  for (const id of ids) {
    const s = body.get(id);
    if (s === undefined) return { found: false, reason: "not_found" };
    parts.push(s);
  }
  return { found: true, text: joinParagraphs(parts) };
}
