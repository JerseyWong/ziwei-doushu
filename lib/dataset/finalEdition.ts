import { zstdDecompressSync } from "node:zlib";
import { AwsClient } from "aws4fetch";
import { resolveEffectiveLunarDate, type LunarMonthPolicy } from "@/lib/ziwei/algorithm";
import { DEFAULT_LEAP_MONTH } from "@/lib/ziwei/school-config";
import type { BirthInfo } from "@/lib/ziwei/types";
import type { TopicKey } from "@/lib/ziwei/db-analysis";

/**
 * 原作者「最终版」数据集：每张盘的大限 12 步、1–100 岁流年（倪师小限看法）解读，各 13 个方面。
 * 存在 Cloudflare R2 私有桶，一张盘一个对象 fe/v1/<盘键>.json.zst（见 scripts/final-edition）。
 */

export type Topics = Record<TopicKey, string>;
export type DaxianEntry = { step: number; age: [number, number]; b: number; palace: string; c: Topics };
export type LiunianEntry = { age: number; b: number; palace: string; stem: string; sihua: string[]; c: Topics };
export type FinalEditionChart = { k: string; refSolar: string; daxian: DaxianEntry[]; liunian: LiunianEntry[] };

/** 取对象：盘键 → 压缩字节；没有返回 null。测试注入假实现。 */
export type ObjectFetcher = (key: string) => Promise<Uint8Array | null>;

export const FE_MAX_AGE = 100;

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * 盘键 jz-lm-ld-h-g：按网站自己排出的那张盘取（闰月按盘上实际口径折算），保证取到的就是屏幕上的盘。
 * 同时返回农历生年，用来平移文中写死的公历年份。
 */
export function finalEditionKey(
  b: BirthInfo & { leapMonthPolicy?: LunarMonthPolicy },
): { key: string; lunarYear: number } {
  const e = resolveEffectiveLunarDate(b.year, b.month, b.day, b.leapMonthPolicy ?? DEFAULT_LEAP_MONTH);
  const jz = (((e.lunarYear - 4) % 60) + 60) % 60;
  return { key: `${pad2(jz)}-${pad2(e.lunarMonth)}-${pad2(e.lunarDay)}-${b.hour}-${b.gender}`, lunarYear: e.lunarYear };
}

/** 数据集按参考生年写死了公历年份；同一张盘六十年一轮，整体平移 delta（60 的倍数）年。 */
export function shiftYears(text: string, delta: number, fromYear: number): string {
  if (delta === 0) return text;
  return text.replace(/(?<!\d)(\d{4})(?= ?年)/g, (m) => {
    const y = Number(m);
    return y >= fromYear && y <= fromYear + 125 ? String(y + delta) : m;
  });
}

function shiftTopics(c: Topics, delta: number, fromYear: number): Topics {
  const out = {} as Topics;
  for (const [k, v] of Object.entries(c)) out[k as TopicKey] = shiftYears(v, delta, fromYear);
  return out;
}

// ─── R2 ───────────────────────────────────────────────────────

let client: { aws: AwsClient; base: string } | null = null;

export function finalEditionConfigured(): boolean {
  const e = process.env;
  return Boolean(e.R2_ENDPOINT && e.R2_BUCKET && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY);
}

/** 读 R2 的默认实现；缺环境变量时报错（调用方先用 finalEditionConfigured 判断）。 */
export const r2Fetcher: ObjectFetcher = async (key) => {
  if (!client) {
    const e = process.env;
    if (!finalEditionConfigured()) throw new Error("R2 is not configured");
    client = {
      aws: new AwsClient({
        accessKeyId: e.R2_ACCESS_KEY_ID!,
        secretAccessKey: e.R2_SECRET_ACCESS_KEY!,
        service: "s3",
        region: "auto",
        retries: 3,
      }),
      base: `${e.R2_ENDPOINT!.replace(/\/+$/, "")}/${e.R2_BUCKET}/fe/v1/`,
    };
  }
  const res = await client.aws.fetch(`${client.base}${key}.json.zst`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

// 缓存压缩字节（约 100 KB 一张），解压解析按需做；同一实例里来回切大限、流年不再重复下载。
const CACHE_MAX = 64;
const cache = new Map<string, Uint8Array>();

async function loadChart(key: string, fetcher: ObjectFetcher): Promise<FinalEditionChart | null> {
  let buf = cache.get(key);
  if (buf) {
    cache.delete(key);
  } else {
    const got = await fetcher(key);
    if (!got) return null;
    buf = got;
  }
  cache.set(key, buf);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return JSON.parse(zstdDecompressSync(buf).toString("utf8")) as FinalEditionChart;
}

/** 仅测试用 */
export function clearFinalEditionCache() {
  cache.clear();
  client = null;
}

export type FlowReadingRequest = { kind: "daxian" | "liunian"; age: number };
export type FlowReading =
  | { kind: "daxian"; step: number; age: [number, number]; palace: string; c: Topics }
  | { kind: "liunian"; age: number; year: number; palace: string; stem: string; sihua: string[]; c: Topics };
export type FlowReadingResult =
  | { found: true; reading: FlowReading }
  | { found: false; reason: "out_of_range" | "not_found" };

/**
 * 按虚岁取大限（覆盖该岁的那一步）或流年（该虚岁）解读，文中年份已平移到用户生年。
 */
export async function readFlowReading(
  b: BirthInfo & { leapMonthPolicy?: LunarMonthPolicy },
  req: FlowReadingRequest,
  fetcher: ObjectFetcher = r2Fetcher,
): Promise<FlowReadingResult> {
  if (!Number.isInteger(req.age) || req.age < 1 || req.age > FE_MAX_AGE) return { found: false, reason: "out_of_range" };
  const { key, lunarYear } = finalEditionKey(b);
  const chart = await loadChart(key, fetcher);
  if (!chart) return { found: false, reason: "not_found" };
  const ref = Number(chart.refSolar.slice(0, 4));
  const refLunarYear = resolveEffectiveLunarDate(ref, Number(chart.refSolar.slice(5, 7)), Number(chart.refSolar.slice(8, 10)), "split").lunarYear;
  const delta = lunarYear - refLunarYear;
  if (req.kind === "daxian") {
    const d = chart.daxian.find((x) => x.age[0] <= req.age && req.age <= x.age[1]);
    if (!d) return { found: false, reason: "out_of_range" };
    return { found: true, reading: { kind: "daxian", step: d.step, age: d.age, palace: d.palace, c: shiftTopics(d.c, delta, refLunarYear) } };
  }
  const x = chart.liunian.find((y) => y.age === req.age);
  if (!x) return { found: false, reason: "out_of_range" };
  return {
    found: true,
    reading: {
      kind: "liunian", age: x.age, year: lunarYear + x.age - 1, palace: x.palace, stem: x.stem, sihua: x.sihua,
      c: shiftTopics(x.c, delta, refLunarYear),
    },
  };
}
