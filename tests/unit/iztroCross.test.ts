import { describe, expect, test } from "vitest";
import { astro } from "iztro";
import { generateChart, resolveEffectiveLunarDate, type LunarMonthPolicy } from "@/lib/ziwei/algorithm";
import { BRANCHES } from "@/lib/ziwei/constants";
import type { BirthInfo } from "@/lib/ziwei/types";

// 与 iztro 默认算法交叉比对：固定种子生成 2,000 个出生信息（1900–2100），
// 比十四主星所在宫支与生年四化。不一致按类别归并，只放行 KNOWN_DIFFS.md 里登记过的类别。
//
// 注意：lib/ziwei/algorithm.ts 在模块加载时对 iztro 做了全局 astro.config（yearDivide:'normal' + brightness），
// 下面先确认这份全局配置在安星算法相关的各项上仍是 iztro 出厂默认值（亮度覆写不影响落宫和四化）。

const SEED = 20261215;
const COUNT = 2000;

const MAJORS = ["紫微", "天机", "太阳", "武曲", "天同", "廉贞", "天府", "太阴", "贪狼", "巨门", "天相", "天梁", "七杀", "破军"] as const;

/** mulberry32：固定种子的可复现伪随机数 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBirthInfos(seed: number, count: number): BirthInfo[] {
  const rand = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const out: BirthInfo[] = [];
  for (let i = 0; i < count; i++) {
    const year = int(1900, 2100);
    const month = int(1, 12);
    const day = int(1, new Date(Date.UTC(year, month, 0)).getUTCDate());
    out.push({ year, month, day, hour: int(0, 11), gender: rand() < 0.5 ? "male" : "female" });
  }
  return out;
}

interface Signature {
  /** 主星 → 宫支 */
  majors: Record<string, string>;
  /** 「星名化X」 → 宫支（生年四化） */
  siHua: Record<string, string>;
}

function fromIztro(info: BirthInfo): Signature {
  const a = astro.bySolar(`${info.year}-${info.month}-${info.day}`, info.hour, info.gender === "male" ? "男" : "女", true, "zh-CN");
  const majors: Record<string, string> = {};
  const siHua: Record<string, string> = {};
  for (const p of a.palaces) {
    for (const s of [...p.majorStars, ...p.minorStars, ...p.adjectiveStars]) {
      if (s.type === "major") majors[s.name] = p.earthlyBranch;
      if (s.mutagen) siHua[`${s.name}化${s.mutagen}`] = p.earthlyBranch;
    }
  }
  return { majors, siHua };
}

function fromEngine(info: BirthInfo, leapMonth?: LunarMonthPolicy): Signature {
  const c = generateChart(info, leapMonth ? { leapMonth } : undefined);
  const majors: Record<string, string> = {};
  const siHua: Record<string, string> = {};
  for (const p of c.palaces) {
    for (const s of p.stars) {
      if (s.type === "major") majors[s.name] = BRANCHES[p.branch];
      if (s.siHua) siHua[`${s.name}化${s.siHua}`] = BRANCHES[p.branch];
    }
  }
  return { majors, siHua };
}

interface Diff {
  info: BirthInfo;
  field: "majors" | "siHua";
  key: string;
  iztro: string | undefined;
  engine: string | undefined;
}

function compare(info: BirthInfo, leapMonth?: LunarMonthPolicy): Diff[] {
  const a = fromIztro(info);
  const b = fromEngine(info, leapMonth);
  const diffs: Diff[] = [];
  // 两边都必须取到十四颗主星与四颗生年四化，防止比对空转（两边同为空也会「一致」）
  for (const sig of [a, b]) {
    if (Object.keys(sig.majors).length !== MAJORS.length || Object.keys(sig.siHua).length !== 4) {
      throw new Error(`签名不完整：${JSON.stringify(info)} ${JSON.stringify(sig)}`);
    }
  }
  for (const field of ["majors", "siHua"] as const) {
    const keys = new Set([...Object.keys(a[field]), ...Object.keys(b[field])]);
    for (const key of keys) {
      if (a[field][key] !== b[field][key]) diffs.push({ info, field, key, iztro: a[field][key], engine: b[field][key] });
    }
  }
  return diffs;
}

/**
 * 差异类别 → 判定函数。只放行这里登记、且在 KNOWN_DIFFS.md 写明原因与代码行的类别。
 * 目前登记为空：2,000 盘逐项一致（见 KNOWN_DIFFS.md）。
 */
const KNOWN_CATEGORIES: Record<string, (d: Diff) => boolean> = {};

function categorize(d: Diff): string {
  for (const [name, match] of Object.entries(KNOWN_CATEGORIES)) if (match(d)) return name;
  return `未登记:${d.field}`;
}

describe("与 iztro 默认算法交叉比对 2,000 盘", () => {
  test("iztro 全局配置在安星相关项上仍是出厂默认", () => {
    const cfg = astro.getConfig();
    expect(cfg.yearDivide).toBe("normal");
    expect(cfg.dayDivide).toBe("forward");
    expect(cfg.algorithm).toBe("default");
    expect(cfg.mutagens).toEqual({});
  });

  test("固定种子样本可复现且覆盖 1900–2100", () => {
    const a = randomBirthInfos(SEED, COUNT);
    expect(randomBirthInfos(SEED, COUNT)).toEqual(a);
    expect(a).toHaveLength(COUNT);
    const years = a.map((x) => x.year);
    expect(Math.min(...years)).toBeLessThanOrEqual(1905);
    expect(Math.max(...years)).toBeGreaterThanOrEqual(2095);
  });

  test("比对器灵敏：非默认闰月口径确实会被判为差异", () => {
    // 1990-06-25 = 闰五月初三；归下月（next-month）按六月排，主星落宫与 iztro 默认（分半，初三归五月）不同
    const info: BirthInfo = { year: 1990, month: 6, day: 25, hour: 3, gender: "male" };
    expect(compare(info)).toEqual([]);
    expect(compare(info, "next-month").length).toBeGreaterThan(0);
  });

  test("十四主星宫支与生年四化：不一致只能落在已登记类别", () => {
    const infos = randomBirthInfos(SEED, COUNT);
    // 样本须含闰月出生（分半口径的两半都要有），否则闰月路径没被比到
    const leapDays = infos.map((i) => resolveEffectiveLunarDate(i.year, i.month, i.day, "split")).filter((e) => e.rawLunarMonth < 0);
    expect(leapDays.some((e) => e.rawLunarDay <= 15)).toBe(true);
    expect(leapDays.some((e) => e.rawLunarDay > 15)).toBe(true);
    const byCategory = new Map<string, Diff[]>();
    let chartsWithDiff = 0;
    for (const info of infos) {
      const diffs = compare(info);
      if (diffs.length) chartsWithDiff++;
      for (const d of diffs) {
        const cat = categorize(d);
        byCategory.set(cat, [...(byCategory.get(cat) ?? []), d]);
      }
    }
    const summary = Object.fromEntries(
      [...byCategory].map(([cat, ds]) => [cat, { count: ds.length, samples: ds.slice(0, 5) }]),
    );
    const unknown = Object.fromEntries(Object.entries(summary).filter(([cat]) => cat.startsWith("未登记")));
    expect(unknown, `出现未登记的差异类别（${chartsWithDiff} 张盘有差异）`).toEqual({});
    expect(Object.keys(fromEngine(infos[0]).majors).sort()).toEqual([...MAJORS].sort());
  }, 600_000);
});
