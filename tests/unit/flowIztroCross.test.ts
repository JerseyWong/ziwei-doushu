import { describe, expect, test } from "vitest";
import { astro } from "iztro";
import { Lunar } from "lunar-javascript";
import { generateChart } from "@/lib/ziwei/algorithm";
import { BRANCHES } from "@/lib/ziwei/constants";
import { flowLayer, liuRiBranch, liuShiBranch, liuYueBranch, monthsOfYear, xiaoXianBranch, type FlowMoment } from "@/lib/ziwei/flow";
import type { BirthInfo } from "@/lib/ziwei/types";

// 小限 / 流月 / 流日 / 流时与 iztro horoscope() 逐个时刻对照（宫位 + 四化）。
// iztro 每次算运限约几十毫秒，耗时较长，与 iztroCross 一样不进 test:unit，用 npm run test:cross 跑。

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

/** iztro 宫位 index 以寅为 0 */
const idxToBranch = (i: number) => (i + 2) % 12;

describe("运限落宫与 iztro horoscope() 一致", () => {
  test("200 张盘 × 每盘 6 个时刻：小限 / 流月 / 流日 / 流时宫位与四化", () => {
    const rand = mulberry32(20261216);
    const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
    const mismatches: string[] = [];
    let compared = 0;
    for (let n = 0; n < 200; n++) {
      const year = int(1930, 2010);
      const month = int(1, 12);
      const day = int(1, new Date(Date.UTC(year, month, 0)).getUTCDate());
      const info: BirthInfo = { year, month, day, hour: int(0, 11), gender: rand() < 0.5 ? "male" : "female" };
      const chart = generateChart(info);
      const a = astro.bySolar(`${year}-${month}-${day}`, info.hour, info.gender === "male" ? "男" : "女", true, "zh-CN");
      for (let k = 0; k < 6; k++) {
        const ty = int(chart.lunarInfo.lunarYear + 1, chart.lunarInfo.lunarYear + 90);
        const months = monthsOfYear(ty);
        const mi = months[int(0, months.length - 1)];
        const m: FlowMoment = { year: ty, month: mi.month, leap: mi.leap, day: int(1, mi.days), hour: int(0, 11) };
        const solar = Lunar.fromYmd(ty, m.leap ? -m.month : m.month, m.day).getSolar();
        const h = a.horoscope(`${solar.getYear()}-${solar.getMonth()}-${solar.getDay()}`, m.hour);
        const tag = `${year}-${month}-${day} h${info.hour} ${info.gender} @ ${ty}/${m.leap ? "闰" : ""}${m.month}/${m.day} ${BRANCHES[m.hour]}`;
        const ours = {
          xiaoxian: xiaoXianBranch(chart, ty),
          liuyue: liuYueBranch(chart, m),
          liuri: liuRiBranch(chart, m),
          liushi: liuShiBranch(chart, m),
        };
        const theirs = {
          xiaoxian: idxToBranch(h.age.index),
          liuyue: idxToBranch(h.monthly.index),
          liuri: idxToBranch(h.daily.index),
          liushi: idxToBranch(h.hourly.index),
        };
        for (const key of Object.keys(ours) as (keyof typeof ours)[]) {
          if (ours[key] !== theirs[key]) mismatches.push(`${tag} ${key}: 我们=${ours[key]} iztro=${theirs[key]}`);
        }
        // 四化：iztro 的 mutagen 为 [禄, 权, 科, 忌] 星名
        const sihua = (view: "xiaoxian" | "liuyue" | "liuri" | "liushi") => {
          const ov = flowLayer(chart, view, m)!.overlay;
          return (["禄", "权", "科", "忌"] as const).map((x) => Object.keys(ov).find((s) => ov[s] === x) ?? "");
        };
        if (sihua("liuyue").join() !== h.monthly.mutagen.join()) mismatches.push(`${tag} 流月四化 ${sihua("liuyue")} vs ${h.monthly.mutagen}`);
        if (sihua("liuri").join() !== h.daily.mutagen.join()) mismatches.push(`${tag} 流日四化 ${sihua("liuri")} vs ${h.daily.mutagen}`);
        if (sihua("liushi").join() !== h.hourly.mutagen.join()) mismatches.push(`${tag} 流时四化 ${sihua("liushi")} vs ${h.hourly.mutagen}`);
        if (sihua("xiaoxian").join() !== h.age.mutagen.join()) mismatches.push(`${tag} 小限四化 ${sihua("xiaoxian")} vs ${h.age.mutagen}`);
        compared++;
      }
    }
    expect(compared).toBe(1200);
    expect(mismatches.slice(0, 10)).toEqual([]);
  }, 600_000);
});

