/**
 * build.ts 的命宫主星核对工作线程：排盘较慢（每张数十毫秒），放到多个线程并行。
 * 收到 { id, jobs: MsJob[] }，回 { id, bad: number[] }（不一致的 jobs 下标）或 { id, error }。
 */
import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import { generateChart } from '../../lib/ziwei/algorithm';

/**
 * iztro 的 kot()（翻译文本反查键）每次都线性扫全部语言包，占排盘七成耗时。
 * 它是纯函数（语言包静态），在本线程内给它加缓存，排盘提速约 4 倍，结果逐字不变
 * （tests/unit/datasetBuild.test.ts 有对照测试）。只改本进程内的模块对象，不改任何文件。
 */
export function memoizeIztroKot() {
  const i18n = createRequire(__filename)('iztro/lib/i18n') as {
    kot: ((value: string, k?: string) => string) & { memoized?: true };
  };
  if (i18n.kot.memoized) return;
  const orig = i18n.kot;
  const cache = new Map<string, string>();
  const memo = Object.assign(
    (value: string, k?: string) => {
      const key = `${value}\u0000${k ?? ''}`;
      let r = cache.get(key);
      if (r === undefined) {
        r = orig(value, k);
        cache.set(key, r);
      }
      return r;
    },
    { memoized: true as const },
  );
  i18n.kot = memo;
}

export interface MsJob {
  y: number;
  m: number;
  d: number;
  h: number;
  g: 'male' | 'female';
  ms: string | null;
}

export function msMatches(j: MsJob): boolean {
  const chart = generateChart({ year: j.y, month: j.m, day: j.d, hour: j.h, gender: j.g });
  const ming = chart.palaces.find((p) => p.branch === chart.mingGongBranch);
  const majors = (ming?.stars ?? []).filter((s) => s.type === 'major').map((s) => s.name);
  return j.ms === null ? majors.length === 0 : majors.includes(j.ms);
}

if (parentPort) memoizeIztroKot();

parentPort?.on('message', ({ id, jobs }: { id: number; jobs: MsJob[] }) => {
  try {
    const bad: number[] = [];
    jobs.forEach((j, i) => {
      if (!msMatches(j)) bad.push(i);
    });
    parentPort!.postMessage({ id, bad });
  } catch (e) {
    parentPort!.postMessage({ id, error: e instanceof Error ? e.stack ?? e.message : String(e) });
  }
});
