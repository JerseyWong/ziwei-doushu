import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { Client } from 'pg';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { generateChart } from '@/lib/ziwei/algorithm';
import { chartKey, decodeIds, joinParagraphs } from '@/lib/dataset/codec';
import { memoizeIztroKot } from '@/scripts/dataset/ms-worker';

const ZSTD = process.env.ZSTD_BIN ?? '/usr/local/bin/zstd';
const ROOT = path.resolve(__dirname, '../..');
const TOPICS = [
  'overview', 'personality', 'love', 'career', 'wealth', 'health', 'family',
  'children', 'move', 'friends', 'home', 'spirit', 'parents',
] as const;

type Birth = { y: number; m: number; d: number; h: number; g: 'male' | 'female' };

function realMs(b: Birth): string | null {
  const chart = generateChart({ year: b.y, month: b.m, day: b.d, hour: b.h, gender: b.g });
  const ming = chart.palaces.find((p) => p.branch === chart.mingGongBranch)!;
  const major = ming.stars.filter((s) => s.type === 'major');
  return major.length ? major[0].name : null;
}

function keyOf(b: Birth) {
  return `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}-${b.h}-${b.g}`;
}

const BIRTHS: Birth[] = [
  { y: 1990, m: 1, d: 1, h: 0, g: 'male' },
  { y: 1990, m: 1, d: 1, h: 1, g: 'male' },
  { y: 1990, m: 1, d: 2, h: 0, g: 'female' },
];
const COMMON = '**共同段**\t含制表符与反斜杠\\';

function texts(i: number): Record<string, string> {
  const c: Record<string, string> = {};
  for (const t of TOPICS) c[t] = `盘${i}-${t} 正文\n单换行\r回车\n\n${COMMON}`;
  if (i === 0) c.overview = 'a\n\n\nb';
  if (i === 0 || i === 1) c.love = '  爱情同文  \n\n' + COMMON + '\n\n';
  return c;
}

function makeYears(dir: string, msOverride?: Record<number, string | null>) {
  const lines = BIRTHS.map((b, i) =>
    JSON.stringify({
      k: keyOf(b), ...b,
      ms: msOverride && i in msOverride ? msOverride[i] : realMs(b),
      t: {}, c: texts(i),
    }),
  );
  const raw = path.join(dir, 'year-1990.jsonl');
  writeFileSync(raw, lines.join('\n') + '\n');
  execFileSync(ZSTD, ['-q', '-f', '--long=27', '--rm', raw, '-o', raw + '.zst']);
  const sha = createHash('sha256').update(readFileSync(raw + '.zst')).digest('hex');
  writeFileSync(path.join(dir, 'SHA256SUMS.txt'), `${sha}  year-1990.jsonl.zst\n`);
}

function run(script: string, args: string[], env: Record<string, string> = {}) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    const p = spawn(process.execPath, ['--import', 'tsx', path.join(ROOT, 'scripts/dataset', script), ...args], {
      cwd: ROOT,
      // 限制 ms 核对线程数：默认 CPU 数减 2，与其他测试文件并行时会让 CPU 超额、导致超时
      env: { ...process.env, BUILD_WORKERS: '2', ...env },
    });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code: code ?? -1, out }));
  });
}

function tmp(prefix: string) {
  return mkdtempSync(path.join(tmpdir(), prefix));
}

describe('datasetBuild', () => {
  const years = tmp('ds-years-');
  const out = tmp('ds-out-');
  let result: { code: number; out: string };

  beforeAll(async () => {
    makeYears(years);
    result = await run('build.ts', [years, out]);
  }, 60_000);

  test('正常构建：退出码 0、ms-mismatch 为空、打印每年进度', () => {
    expect(result.code, result.out).toBe(0);
    expect(readFileSync(path.join(out, 'ms-mismatch.txt'), 'utf8')).toBe('');
    expect(result.out).toMatch(/\[1\/1\] year-1990 charts=3 paras=\d+ texts=\d+ 用时[\d.]+s/);
  });

  test('topic_texts 比方面总数少 1，manifest 行数正确', () => {
    const m = JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8'));
    expect(m.rows.charts).toBe(3);
    expect(m.rows.topic_texts).toBe(3 * 13 - 1);
    const paraLines = readFileSync(path.join(out, 'paragraphs.tsv'), 'utf8').split('\n').filter(Boolean);
    const ttLines = readFileSync(path.join(out, 'topic_texts.tsv'), 'utf8').split('\n').filter(Boolean);
    const chLines = readFileSync(path.join(out, 'charts.tsv'), 'utf8').split('\n').filter(Boolean);
    expect(m.rows.paragraphs).toBe(paraLines.length);
    expect(m.rows.topic_texts).toBe(ttLines.length);
    expect(m.rows.charts).toBe(chLines.length);
    expect(Object.keys(m.checksums).sort()).toEqual(['charts', 'paragraphs', 'topic_texts']);
  });

  test('出现最多的段落编号为 0', () => {
    const first = readFileSync(path.join(out, 'paragraphs.tsv'), 'utf8').split('\n')[0];
    expect(first).toBe('0\t**共同段**\\t含制表符与反斜杠\\\\');
  });

  test('charts.tsv 按 chart_key 升序，键与 codec 一致', () => {
    const keys = readFileSync(path.join(out, 'charts.tsv'), 'utf8').split('\n').filter(Boolean)
      .map((l) => Number(l.split('\t')[0]));
    const expected = BIRTHS.map((b) => chartKey({ year: b.y, month: b.m, day: b.d, hour: b.h, gender: b.g })!)
      .sort((a, b) => a - b);
    expect(keys).toEqual(expected);
  });

  test('ms 写错的盘：退出码非 0，ms-mismatch.txt 含该盘键', async () => {
    const y2 = tmp('ds-years-bad-');
    const o2 = tmp('ds-out-bad-');
    const wrong = realMs(BIRTHS[1]) === '紫微' ? '贪狼' : '紫微';
    makeYears(y2, { 1: wrong });
    const r = await run('build.ts', [y2, o2]);
    expect(r.code).not.toBe(0);
    const mm = readFileSync(path.join(o2, 'ms-mismatch.txt'), 'utf8');
    expect(mm).toContain(keyOf(BIRTHS[1]));
    expect(mm).not.toContain(keyOf(BIRTHS[0]));
  }, 60_000);

  test('校验码不符：退出码非 0，不产出 manifest', async () => {
    const y3 = tmp('ds-years-sha-');
    const o3 = tmp('ds-out-sha-');
    makeYears(y3);
    writeFileSync(path.join(y3, 'SHA256SUMS.txt'), `${'0'.repeat(64)}  year-1990.jsonl.zst\n`);
    const r = await run('build.ts', [y3, o3]);
    expect(r.code).not.toBe(0);
    expect(existsSync(path.join(o3, 'manifest.json'))).toBe(false);
  }, 60_000);

  test('ms 核对线程给 iztro kot 加缓存后，排盘结果逐字不变', () => {
    const samples: Birth[] = [];
    for (let i = 0; i < 48; i++) {
      samples.push({ y: 1950 + i * 2, m: (i % 12) + 1, d: (i % 28) + 1, h: i % 12, g: i % 2 ? 'female' : 'male' });
    }
    const gen = (b: Birth) => JSON.stringify(generateChart({ year: b.y, month: b.m, day: b.d, hour: b.h, gender: b.g }));
    const before = samples.map(gen);
    memoizeIztroKot();
    expect(samples.map(gen)).toEqual(before);
  });

  /** 从库里还原 3 张盘全部方面，与夹具原文逐字比对。 */
  async function expectRoundtrip(q: <T>(sql: string, params?: unknown[]) => Promise<T[]>) {
    const paras = new Map<number, string>();
    for (const r of await q<{ id: number; body: string }>('select id, body from paragraphs')) paras.set(r.id, r.body);
    for (const [i, b] of BIRTHS.entries()) {
      const key = chartKey({ year: b.y, month: b.m, day: b.d, hour: b.h, gender: b.g })!;
      const row = (await q<Record<string, number | string | null>>('select * from charts where chart_key = $1', [key]))[0];
      expect(row.ms).toBe(realMs(b));
      for (const t of TOPICS) {
        const tt = (await q<{ para_ids: Uint8Array }>('select para_ids from topic_texts where id = $1', [row[t]]))[0];
        const text = joinParagraphs(decodeIds(new Uint8Array(tt.para_ids)).map((id) => paras.get(id)!));
        expect(text).toBe(texts(i)[t]);
      }
    }
  }

  // PGlite 经 socket 不支持 COPY FROM STDIN（协议同步丢失），这里用它自带的 /dev/blob 导入同一批 TSV，
  // 再用 verify-remote.ts 经 socket 核对：验证 TSV 转义与远端校验 SQL 跟 manifest 逐位一致。
  describe('verify-remote（PGlite + pglite-socket）', () => {
    let pg: PGlite;
    let server: PGLiteSocketServer;
    let url: string;

    beforeAll(async () => {
      pg = await PGlite.create();
      await pg.exec(readFileSync(path.join(ROOT, 'db/dataset-schema.sql'), 'utf8'));
      for (const t of ['paragraphs', 'topic_texts', 'charts']) {
        const blob = new Blob([readFileSync(path.join(out, `${t}.tsv`))]);
        await pg.query(`copy ${t} from '/dev/blob'`, [], { blob });
      }
      server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1', maxConnections: 8 });
      await server.start();
      url = `postgres://postgres:postgres@${server.getServerConn()}/postgres`;
    });
    afterAll(async () => {
      await server?.stop().catch(() => {});
      await pg?.close().catch(() => {});
    });

    test('远端校验值与本地 manifest 一致，正文逐字还原', async () => {
      const v = await run('verify-remote.ts', [out], { DATASET_DATABASE_URL: url });
      expect(v.code, v.out).toBe(0);
      expect(v.out).toMatch(/pg_database_size/);
      await expectRoundtrip(async (sql, params) => (await pg.query(sql, params as unknown[])).rows as never);
    }, 60_000);

    test('远端数据被改动时 verify-remote 以非零码退出', async () => {
      await pg.query("update charts set ms = coalesce(ms, '') || 'x' where chart_key = (select min(chart_key) from charts)");
      const v = await run('verify-remote.ts', [out], { DATASET_DATABASE_URL: url });
      expect(v.code).not.toBe(0);
      expect(v.out).toMatch(/\[charts\] 不一致/);
    }, 60_000);
  });

  // upload.ts 走 COPY FROM STDIN，需要真 PostgreSQL：本机有 initdb 时起一个临时集群测试，否则跳过。
  const PG_BIN = process.env.PG_BIN ?? '/Library/PostgreSQL/17/bin';
  describe.skipIf(!existsSync(path.join(PG_BIN, 'initdb')))('upload（临时本机 PostgreSQL）', () => {
    const dataDir = tmp('ds-pg-');
    let url: string;
    let client: Client;

    beforeAll(async () => {
      const port = await new Promise<number>((resolve) => {
        const srv = createServer().listen(0, '127.0.0.1', () => {
          const p = (srv.address() as { port: number }).port;
          srv.close(() => resolve(p));
        });
      });
      execFileSync(path.join(PG_BIN, 'initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8', '--no-locale'], { stdio: 'ignore' });
      execFileSync(path.join(PG_BIN, 'pg_ctl'), [
        '-D', dataDir, '-w', '-l', path.join(dataDir, 'log.txt'),
        '-o', `-p ${port} -k ${dataDir} -c listen_addresses=127.0.0.1`, 'start',
      ], { stdio: 'ignore' });
      url = `postgres://postgres@127.0.0.1:${port}/postgres`;
      client = new Client({ connectionString: url });
      await client.connect();
    }, 60_000);
    afterAll(async () => {
      await client?.end().catch(() => {});
      try {
        execFileSync(path.join(PG_BIN, 'pg_ctl'), ['-D', dataDir, '-m', 'immediate', 'stop'], { stdio: 'ignore' });
      } catch {}
    });

    test('上传 → verify-remote 通过 → 正文逐字还原', async () => {
      const up = await run('upload.ts', [out], { DATASET_DATABASE_URL: url });
      expect(up.code, up.out).toBe(0);
      expect(up.out).toMatch(/\[charts\] 完成 3 行/);
      const v = await run('verify-remote.ts', [out], { DATASET_DATABASE_URL: url });
      expect(v.code, v.out).toBe(0);
      await expectRoundtrip(async (sql, params) => (await client.query(sql, params as unknown[])).rows);
    }, 60_000);

    test('表已非空时 upload 拒绝运行且不改动数据', async () => {
      const up = await run('upload.ts', [out], { DATASET_DATABASE_URL: url });
      expect(up.code).not.toBe(0);
      expect(up.out).toMatch(/已存在且非空/);
      const v = await run('verify-remote.ts', [out], { DATASET_DATABASE_URL: url });
      expect(v.code, v.out).toBe(0);
    }, 60_000);

    test('缺少 DATASET_DATABASE_URL 时报错退出', async () => {
      const up = await run('upload.ts', [out], { DATASET_DATABASE_URL: '' });
      expect(up.code).not.toBe(0);
      expect(up.out).toMatch(/DATASET_DATABASE_URL/);
    }, 60_000);
  });
});
