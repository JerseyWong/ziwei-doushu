/**
 * 远端核对：行数与校验值必须与 manifest.json 一致，库大小不得超过 800 MB。
 *
 *   DATASET_DATABASE_URL=… node --import tsx scripts/dataset/verify-remote.ts <输出目录>
 *
 * 校验值算法与 build.ts 完全一致（按主键升序，以 ',' 连接后取 md5）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

export const SIZE_LIMIT_BYTES = 838_860_800; // 800 MB

const TOPIC_COLS = [
  'overview', 'personality', 'love', 'career', 'wealth', 'health', 'family',
  'children', 'move', 'friends', 'home', 'spirit', 'parents',
];

export const CHECK_SQL: Record<'paragraphs' | 'topic_texts' | 'charts', string> = {
  paragraphs: `select count(*)::int as n,
    coalesce(md5(string_agg(id || ':' || md5(body), ',' order by id)), '') as sum from paragraphs`,
  topic_texts: `select count(*)::int as n,
    coalesce(md5(string_agg(id || ':' || md5(para_ids), ',' order by id)), '') as sum from topic_texts`,
  charts: `select count(*)::int as n,
    coalesce(md5(string_agg(chart_key || ':' || coalesce(ms, '') || ':' || ${TOPIC_COLS.join(" || ':' || ")},
      ',' order by chart_key)), '') as sum from charts`,
};

async function main() {
  const outDir = process.argv[2];
  if (!outDir) throw new Error('用法：node --import tsx scripts/dataset/verify-remote.ts <输出目录>');
  const url = process.env.DATASET_DATABASE_URL;
  if (!url) throw new Error('缺少环境变量 DATASET_DATABASE_URL');
  const manifest = JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));

  const client = new Client({ connectionString: url });
  await client.connect();
  let ok = true;
  try {
    for (const [table, sql] of Object.entries(CHECK_SQL) as [keyof typeof CHECK_SQL, string][]) {
      const t0 = Date.now();
      const { n, sum } = (await client.query<{ n: number; sum: string }>(sql)).rows[0];
      const wantN = manifest.rows[table];
      const wantSum = manifest.checksums[table];
      const good = n === wantN && sum === wantSum;
      ok &&= good;
      console.log(
        `[${table}] ${good ? '一致' : '不一致'} 行数 ${n}/${wantN} 校验值 ${sum}/${wantSum} ` +
          `用时${((Date.now() - t0) / 1000).toFixed(1)}s`,
      );
    }
    const size = Number(
      (await client.query<{ s: string }>('select pg_database_size(current_database())::text as s')).rows[0].s,
    );
    console.log(`pg_database_size = ${size} 字节（${(size / 1048576).toFixed(1)} MB，上限 800 MB）`);
    if (size > SIZE_LIMIT_BYTES) {
      console.error('数据库超过 800 MB：停下找站长商量，不要继续。');
      ok = false;
    }
  } finally {
    await client.end();
  }
  if (!ok) {
    console.error('远端核对未通过');
    process.exit(1);
  }
  console.log('远端核对通过');
}

main().catch((e) => {
  console.error(`错误：${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
