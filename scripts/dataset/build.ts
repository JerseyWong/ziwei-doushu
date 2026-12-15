/**
 * 数据集本地构建（一次性，不连网）。
 *
 *   node --max-old-space-size=6144 --import tsx scripts/dataset/build.ts <years目录> <输出目录>
 *
 * 1. 按 SHA256SUMS.txt 校验每个 year-*.jsonl.zst，不符即退出。
 * 2. 第一遍：zstd -dc --long=27 流式读取，统计每个段落出现次数。
 * 3. 段落按次数降序（并列按首次出现顺序）编号 0..N-1。
 * 4. 第二遍：每张盘每个方面切段 → 编号列表 → encodeIds，按编码字节去重得 topic_texts 编号；
 *    当场解码拼回与原文比对，不一致即退出；用 generateChart 核对命宫主星 ms
 *    （排盘慢，在 BUILD_WORKERS 个工作线程里并行，默认 CPU 数减 2）。
 * 5. 输出 paragraphs.tsv、topic_texts.tsv、charts.tsv（PostgreSQL COPY 文本格式）、
 *    manifest.json、ms-mismatch.txt。ms-mismatch.txt 非空时以非零码退出。
 */
import { spawn } from 'node:child_process';
import { createHash, type Hash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, type WriteStream } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { chartKey, decodeIds, encodeIds, joinParagraphs, splitParagraphs } from '../../lib/dataset/codec';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { MsJob } from './ms-worker';

export const TOPICS = [
  'overview', 'personality', 'love', 'career', 'wealth', 'health', 'family',
  'children', 'move', 'friends', 'home', 'spirit', 'parents',
] as const;

const ZSTD = process.env.ZSTD_BIN ?? (existsSync('/usr/local/bin/zstd') ? '/usr/local/bin/zstd' : 'zstd');

interface Row {
  k: string;
  y: number;
  m: number;
  d: number;
  h: number;
  g: 'male' | 'female';
  ms: string | null;
  c: Record<string, string>;
}

class Fatal extends Error {}

function fail(msg: string): never {
  throw new Fatal(msg);
}

/** PostgreSQL COPY 文本格式的字段转义。 */
export function copyEscape(s: string): string {
  return s.replace(/[\\\n\r\t]/g, (ch) => (ch === '\\' ? '\\\\' : ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : '\\t'));
}

function md5hex(data: string | Uint8Array): string {
  return createHash('md5').update(data).digest('hex');
}

/** 以 ',' 连接的流式 md5：与远端 md5(string_agg(x, ',' order by …)) 等价。 */
class JoinedMd5 {
  private h: Hash = createHash('md5');
  private first = true;
  add(part: string) {
    if (!this.first) this.h.update(',');
    this.h.update(part);
    this.first = false;
  }
  digest() {
    return this.h.digest('hex');
  }
}

async function write(ws: WriteStream, s: string) {
  if (!ws.write(s)) await once(ws, 'drain');
}

async function closeStream(ws: WriteStream) {
  ws.end();
  await once(ws, 'finish');
}

function verifyChecksums(dir: string): string[] {
  const sumsPath = path.join(dir, 'SHA256SUMS.txt');
  if (!existsSync(sumsPath)) fail(`缺少 ${sumsPath}`);
  const expected = new Map<string, string>();
  for (const line of readFileSync(sumsPath, 'utf8').split('\n')) {
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim());
    if (m) expected.set(m[2], m[1]);
  }
  const files = readdirSync(dir).filter((f) => /^year-\d{4}\.jsonl\.zst$/.test(f)).sort();
  if (files.length === 0) fail(`${dir} 下没有 year-*.jsonl.zst`);
  for (const f of files) {
    const want = expected.get(f);
    if (!want) fail(`SHA256SUMS.txt 中没有 ${f}`);
    const got = createHash('sha256').update(readFileSync(path.join(dir, f))).digest('hex');
    if (got !== want) fail(`校验码不符：${f} 期望 ${want} 实得 ${got}`);
  }
  for (const f of expected.keys()) {
    if (/^year-\d{4}\.jsonl\.zst$/.test(f) && !files.includes(f)) fail(`缺少文件 ${f}`);
  }
  return files;
}

async function* readRows(file: string): AsyncGenerator<Row> {
  const child = spawn(ZSTD, ['-dc', '--long=27', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  const closed = new Promise<number>((resolve) => child.on('close', (code) => resolve(code ?? -1)));
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let n = 0;
  for await (const line of rl) {
    n++;
    if (!line) continue;
    let row: Row;
    try {
      row = JSON.parse(line);
    } catch {
      fail(`${path.basename(file)} 第 ${n} 行不是合法 JSON`);
    }
    yield row;
  }
  const code = await closed;
  if (code !== 0) fail(`zstd 解压 ${path.basename(file)} 失败（退出码 ${code}）：${stderr.trim()}`);
}

function checkRow(row: Row, file: string): number {
  const key = chartKey({ year: row.y, month: row.m, day: row.d, hour: row.h, gender: row.g });
  if (key === null || (row.g !== 'male' && row.g !== 'female')) fail(`${file} 中盘 ${row.k} 出生信息非法`);
  const expectK = `${row.y}-${String(row.m).padStart(2, '0')}-${String(row.d).padStart(2, '0')}-${row.h}-${row.g}`;
  if (row.k !== expectK) fail(`${file} 中盘键 ${row.k} 与字段不符（应为 ${expectK}）`);
  if (!row.c || typeof row.c !== 'object') fail(`${row.k} 缺少 c`);
  for (const t of TOPICS) if (typeof row.c[t] !== 'string') fail(`${row.k} 缺少方面 ${t}`);
  if (Object.keys(row.c).length !== TOPICS.length) fail(`${row.k} 的方面数不是 ${TOPICS.length}`);
  if (row.ms !== null && typeof row.ms !== 'string') fail(`${row.k} 的 ms 类型非法`);
  return key;
}

/** 工作线程池：把命宫主星核对分批派出去，返回不一致的下标。 */
class MsPool {
  private workers: Worker[] = [];
  private pending = new Map<number, { resolve: (bad: number[]) => void; reject: (e: Error) => void }>();
  private nextId = 0;
  private rr = 0;

  constructor(n: number) {
    const file = path.join(__dirname, 'ms-worker.ts');
    for (let i = 0; i < n; i++) {
      const w = new Worker(file);
      w.on('message', (msg: { id: number; bad?: number[]; error?: string }) => {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`ms 核对线程出错：${msg.error}`));
        else p.resolve(msg.bad!);
      });
      w.on('error', (e) => {
        for (const p of this.pending.values()) p.reject(e);
        this.pending.clear();
      });
      this.workers.push(w);
    }
  }

  check(jobs: MsJob[]): Promise<number[]> {
    const id = this.nextId++;
    const w = this.workers[this.rr++ % this.workers.length];
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      w.postMessage({ id, jobs });
    });
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

const MS_BATCH = 200;

const secs = (t0: number) => ((Date.now() - t0) / 1000).toFixed(1);

export async function build(yearsDir: string, outDir: string): Promise<number> {
  const tAll = Date.now();
  mkdirSync(outDir, { recursive: true });
  console.log(`[校验] SHA256SUMS.txt …`);
  const files = verifyChecksums(yearsDir);
  const total = files.length;
  console.log(`[校验] ${total} 个文件全部一致`);

  // ---- 第一遍：段落计数（Map 插入顺序即首次出现顺序） ----
  console.log(`[第一遍] 统计段落出现次数`);
  const counts = new Map<string, number>();
  let charts1 = 0;
  for (const [i, f] of files.entries()) {
    const t0 = Date.now();
    let n = 0;
    for await (const row of readRows(path.join(yearsDir, f))) {
      checkRow(row, f);
      for (const t of TOPICS) {
        for (const p of splitParagraphs(row.c[t])) {
          const c = counts.get(p);
          // 新段落存一份独立拷贝：split 产生的子串可能引用整篇原文，长期持有会撑爆内存
          if (c === undefined) counts.set(Buffer.from(p, 'utf8').toString('utf8'), 1);
          else counts.set(p, c + 1);
        }
      }
      n++;
    }
    charts1 += n;
    console.log(`[第一遍 ${i + 1}/${total}] ${f.slice(0, 9)} charts=${n} paras=${counts.size} texts=- 用时${secs(t0)}s`);
  }

  // ---- 编号：次数降序，并列按首次出现顺序（sort 稳定） ----
  const order = [...counts.entries()].map(([p, c], idx) => ({ p, c, idx }));
  order.sort((a, b) => b.c - a.c || a.idx - b.idx);
  const paraId = new Map<string, number>();
  const paraHash = new JoinedMd5();
  let paraBytes = 0;
  const paraWs = createWriteStream(path.join(outDir, 'paragraphs.tsv'));
  for (const [id, { p }] of order.entries()) {
    paraId.set(p, id);
    paraHash.add(`${id}:${md5hex(p)}`);
    paraBytes += Buffer.byteLength(p);
    await write(paraWs, `${id}\t${copyEscape(p)}\n`);
  }
  await closeStream(paraWs);
  const paraBodies = order.map((o) => o.p);
  counts.clear();
  order.length = 0;
  console.log(`[编号] paras=${paraBodies.length} 正文 ${(paraBytes / 1048576).toFixed(1)} MB`);

  // ---- 第二遍：方面全文去重、逐条还原比对、ms 核对 ----
  console.log(`[第二遍] 编码方面全文并核对`);
  const textId = new Map<string, number>(); // key: 编码字节的 latin1 字符串
  const ttHash = new JoinedMd5();
  const chHash = new JoinedMd5();
  const ttWs = createWriteStream(path.join(outDir, 'topic_texts.tsv'));
  const chWs = createWriteStream(path.join(outDir, 'charts.tsv'));
  const mmWs = createWriteStream(path.join(outDir, 'ms-mismatch.txt'));
  const nWorkers = Math.max(1, Number(process.env.BUILD_WORKERS) || cpus().length - 2);
  const pool = new MsPool(nWorkers);
  console.log(`[第二遍] 命宫主星核对线程 ${nWorkers} 个`);
  let mismatches = 0;
  let refs = 0;
  let charts = 0;
  let lastKey = -1;
  try {
    for (const [i, f] of files.entries()) {
      const t0 = Date.now();
      const msChecks: Promise<string[]>[] = [];
      let batch: { job: MsJob; k: string }[] = [];
      const flush = () => {
        if (batch.length === 0) return;
        const b = batch;
        batch = [];
        msChecks.push(pool.check(b.map((x) => x.job)).then((bad) => bad.map((j) => b[j].k)));
      };
      const yearRows: { key: number; line: string; hashPart: string }[] = [];
      for await (const row of readRows(path.join(yearsDir, f))) {
        const key = checkRow(row, f);
        const ids: number[] = [];
        for (const t of TOPICS) {
          const text = row.c[t];
          const pids = splitParagraphs(text).map((p) => paraId.get(p)!);
          refs += pids.length;
          const enc = encodeIds(pids);
          const back = joinParagraphs(decodeIds(enc).map((id) => paraBodies[id]));
          if (back !== text) fail(`还原不一致：${row.k} ${t}`);
          const encKey = Buffer.from(enc).toString('latin1');
          let tid = textId.get(encKey);
          if (tid === undefined) {
            tid = textId.size;
            textId.set(encKey, tid);
            const hex = Buffer.from(enc).toString('hex');
            ttHash.add(`${tid}:${md5hex(enc)}`);
            await write(ttWs, `${tid}\t\\\\x${hex}\n`);
          }
          ids.push(tid);
        }
        batch.push({
          job: { y: row.y, m: row.m, d: row.d, h: row.h, g: row.g, ms: row.ms },
          k: `${row.k}\tms=${row.ms === null ? 'null' : row.ms}`,
        });
        if (batch.length >= MS_BATCH) flush();
        const ms = row.ms === null ? '\\N' : copyEscape(row.ms);
        yearRows.push({
          key,
          line: `${key}\t${ms}\t${ids.join('\t')}\n`,
          hashPart: `${key}:${row.ms ?? ''}:${ids.join(':')}`,
        });
      }
      flush();
      for (const bad of await Promise.all(msChecks)) {
        for (const line of bad) {
          mismatches++;
          await write(mmWs, line + '\n');
        }
      }
      yearRows.sort((a, b) => a.key - b.key);
      for (const r of yearRows) {
        if (r.key <= lastKey) fail(`盘键重复或年份文件次序错乱：${r.key}`);
        lastKey = r.key;
        chHash.add(r.hashPart);
        await write(chWs, r.line);
      }
      charts += yearRows.length;
      console.log(
        `[${i + 1}/${total}] ${f.slice(0, 9)} charts=${yearRows.length} paras=${paraBodies.length} ` +
          `texts=${textId.size} 用时${secs(t0)}s ms不符累计=${mismatches}`,
      );
    }
  } finally {
    await pool.close();
  }
  await Promise.all([closeStream(ttWs), closeStream(chWs), closeStream(mmWs)]);
  if (charts !== charts1) fail(`两遍盘数不一致：${charts1} vs ${charts}`);

  const manifest = {
    rows: { paragraphs: paraBodies.length, topic_texts: textId.size, charts },
    checksums: { paragraphs: paraHash.digest(), topic_texts: ttHash.digest(), charts: chHash.digest() },
    paragraphRefs: refs,
    paragraphBytes: paraBytes,
    msMismatches: mismatches,
    years: total,
  };
  writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(
    `完成 charts=${charts} paras=${paraBodies.length} texts=${textId.size} refs=${refs} ` +
      `ms不符=${mismatches} 总用时${secs(tAll)}s`,
  );
  if (mismatches > 0) {
    console.error(`命宫主星不一致 ${mismatches} 张，见 ${path.join(outDir, 'ms-mismatch.txt')}`);
    return 2;
  }
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const [yearsDir, outDir] = process.argv.slice(2);
  if (!yearsDir || !outDir) {
    console.error('用法：node --max-old-space-size=6144 --import tsx scripts/dataset/build.ts <years目录> <输出目录>');
    process.exit(64);
  }
  build(yearsDir, outDir).then(
    (code) => process.exit(code),
    (e) => {
      console.error(e instanceof Fatal ? `错误：${e.message}` : e);
      process.exit(1);
    },
  );
}
