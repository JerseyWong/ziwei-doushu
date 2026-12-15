/**
 * 把 build.ts 的产出上传到数据集库（一次性）。
 *
 *   DATASET_DATABASE_URL=… node --import tsx scripts/dataset/upload.ts <输出目录>
 *
 * 在同一个事务里：建表（db/dataset-schema.sql）→ 三张表各一次 COPY … FROM STDIN → 提交。
 * 任一表已存在且非空时拒绝运行；中途失败整体回滚，可直接重跑。
 */
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Client } from 'pg';
import { from as copyFrom } from 'pg-copy-streams';

export const TABLES = [
  { name: 'paragraphs', file: 'paragraphs.tsv', cols: 'id, body' },
  { name: 'topic_texts', file: 'topic_texts.tsv', cols: 'id, para_ids' },
  {
    name: 'charts',
    file: 'charts.tsv',
    cols: 'chart_key, ms, overview, personality, love, career, wealth, health, family, children, move, friends, home, spirit, parents',
  },
] as const;

const PROGRESS_EVERY = 100_000;

function lineCounter(table: string) {
  let lines = 0;
  let next = PROGRESS_EVERY;
  const t = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      for (let i = chunk.indexOf(10); i !== -1; i = chunk.indexOf(10, i + 1)) lines++;
      while (lines >= next) {
        console.log(`[${table}] ${next.toLocaleString('en-US')} 行`);
        next += PROGRESS_EVERY;
      }
      cb(null, chunk);
    },
  });
  return { t, count: () => lines };
}

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('用法：node --import tsx scripts/dataset/upload.ts <输出目录>');
  const url = process.env.DATASET_DATABASE_URL;
  if (!url) throw new Error('缺少环境变量 DATASET_DATABASE_URL');
  const manifest = JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  for (const t of TABLES) {
    if (!existsSync(path.join(outDir, t.file))) throw new Error(`缺少 ${t.file}`);
  }
  const schemaSql = readFileSync(path.resolve(__dirname, '../../db/dataset-schema.sql'), 'utf8');

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const missing: string[] = [];
    for (const t of TABLES) {
      const reg = await client.query<{ r: string | null }>('select to_regclass($1) as r', [`public.${t.name}`]);
      if (reg.rows[0].r === null) {
        missing.push(t.name);
        continue;
      }
      const any = await client.query(`select 1 from ${t.name} limit 1`);
      if (any.rowCount) throw new Error(`表 ${t.name} 已存在且非空，拒绝运行（如需重传请先由站长确认后清表）`);
    }
    if (missing.length > 0 && missing.length < TABLES.length) {
      throw new Error(`只有部分表存在（缺 ${missing.join(', ')}），请先检查数据库再运行`);
    }

    await client.query('begin');
    if (missing.length === TABLES.length) {
      console.log('[建表] 执行 db/dataset-schema.sql');
      await client.query(schemaSql);
    } else {
      console.log('[建表] 三张表已存在且为空，跳过建表');
    }
    for (const t of TABLES) {
      const t0 = Date.now();
      const counter = lineCounter(t.name);
      const copy = client.query(copyFrom(`copy ${t.name} (${t.cols}) from stdin`));
      await pipeline(createReadStream(path.join(outDir, t.file)), counter.t, copy);
      const expected = manifest.rows[t.name];
      if (copy.rowCount !== expected) {
        throw new Error(`${t.name} 写入 ${copy.rowCount} 行，manifest 记 ${expected} 行`);
      }
      console.log(`[${t.name}] 完成 ${copy.rowCount} 行，用时${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    await client.query('commit');
    await client.query('analyze');
    console.log('上传完成。下一步：node --import tsx scripts/dataset/verify-remote.ts ' + outDir);
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(`错误：${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
