import { describe, expect, test } from "vitest";
import { chartFromBirthInfo } from "@/lib/server/birth";
import { chartFacts } from "@/lib/server/grounding/facts";
import { BRANCHES } from "@/lib/ziwei/constants";
import { flowLayer, monthsOfYear, type FlowMoment } from "@/lib/ziwei/flow";
import type { BirthInfo } from "@/lib/ziwei/types";
import { getChildhoodYears, getDaXianIndexForYear, getDaXianYears, isChildhoodYear, type YunxianView } from "@/lib/ziwei/yunxian-context";

// 七个档位 × 多张盘 × 边界时刻：AI 材料必须齐全、无异常值，且与已和 iztro 对照过的落宫函数一致。

const BIRTHS: BirthInfo[] = [
  { year: 1990, month: 1, day: 1, hour: 0, gender: "male" },
  { year: 1985, month: 7, day: 20, hour: 11, gender: "female" },
  { year: 2022, month: 5, day: 10, hour: 6, gender: "male" },   // 近年出生：童限、出生前
  { year: 2023, month: 4, day: 10, hour: 3, gender: "female" }, // 农历闰二月下半月出生
];

const VIEWS: YunxianView[] = ["mingpan", "daxian", "xiaoxian", "liunian", "liuyue", "liuri", "liushi"];
const LABEL: Record<string, string> = {
  daxian: "大限", xiaoxian: "小限", liunian: "流年", liuyue: "流月", liuri: "流日", liushi: "流时",
};
const LAYERS: Record<string, string[]> = {
  daxian: ["daxian"],
  xiaoxian: ["daxian", "liunian", "xiaoxian"],
  liunian: ["daxian", "liunian", "xiaoxian"],
  liuyue: ["daxian", "liunian", "liuyue"],
  liuri: ["daxian", "liunian", "liuyue", "liuri"],
  liushi: ["daxian", "liunian", "liuyue", "liuri", "liushi"],
};

function momentsFor(birthYear: number): FlowMoment[] {
  const years = [birthYear - 1, birthYear + 2, birthYear + 30, 2025, 2027, 2100];
  const out: FlowMoment[] = [];
  for (const year of years) {
    const months = monthsOfYear(year);
    const last = months[months.length - 1];
    out.push({ year, month: 1, leap: false, day: 1, hour: 0 });
    out.push({ year, month: last.month, leap: last.leap, day: last.days, hour: 11 });
    const leap = months.find((m) => m.leap);
    if (leap) out.push({ year, month: leap.month, leap: true, day: 20, hour: 6 });
  }
  return out;
}

const rowsAfter = (text: string, header: string) => {
  const i = text.indexOf(header);
  if (i < 0) return [];
  return text.slice(i).split("\n").slice(1).filter((l) => l.startsWith("- "));
};

describe("运限材料矩阵", () => {
  for (const birth of BIRTHS) {
    test(`${birth.year}-${birth.month}-${birth.day} ${birth.gender}：七档 × 边界时刻`, () => {
      const chart = chartFromBirthInfo(birth);
      let checked = 0;
      for (const m of momentsFor(birth.year)) {
        for (const view of VIEWS) {
          const t = chartFacts(chart, { view, liunianYear: m.year, moment: m });
          const where = `${view} @ ${m.year}/${m.leap ? "闰" : ""}${m.month}/${m.day} h${m.hour}`;
          expect(t, where).not.toMatch(/undefined|NaN|null/);
          if (view === "mingpan") {
            expect(t, where).not.toContain("运限详情");
            continue;
          }
          expect(t, where).toContain("运限起法（本站排盘口径");

          // 自身与上层：每层要么有十二宫与命宫，要么明确写「无此运限」
          for (const v of LAYERS[view]) {
            const label = LABEL[v];
            const layer = flowLayer(chart, v as Exclude<YunxianView, "mingpan">, m)!;
            const head = t.split("\n").find((l) => l.startsWith(`【${label}】`));
            expect(head, `${where} 缺【${label}】`).toBeTruthy();
            if (layer.mingBranch === null) {
              expect(head, where).toContain("无此运限");
              continue;
            }
            expect(head, where).toContain(`${label}命宫在${BRANCHES[layer.mingBranch]}`);
            const mapping = t.split("\n").find((l) => l.startsWith(`${label}十二宫：`))!;
            const branches = [...mapping.matchAll(new RegExp(`${label}\\S{1,2}宫在([子丑寅卯辰巳午未申酉戌亥])`, "g"))].map((x) => x[1]);
            expect(new Set(branches).size, `${where} ${label}十二宫`).toBe(12);
            if (layer.stemIndex !== null) expect(t, where).toContain(`${label}四化（`);
          }

          // 下一层逐项总览
          if (view === "daxian") {
            const idx = getDaXianIndexForYear(chart, m.year);
            const years = idx >= 0 ? getDaXianYears(chart, idx) : isChildhoodYear(chart, m.year) ? getChildhoodYears(chart) : [];
            expect(rowsAfter(t, "本限逐年流年总览"), where).toHaveLength(years.length);
          }
          if (view === "liunian" || view === "xiaoxian") {
            const rows = rowsAfter(t, `${m.year} 年逐月流月总览`);
            expect(rows, where).toHaveLength(monthsOfYear(m.year).length);
            const first = flowLayer(chart, "liuyue", { ...m, month: 1, leap: false, day: 1 })!;
            if (first.mingBranch !== null) expect(rows[0], where).toContain(`流月命宫在${BRANCHES[first.mingBranch]}`);
          }
          if (view === "liuyue") {
            const days = monthsOfYear(m.year).find((x) => x.month === m.month && x.leap === m.leap)!.days;
            expect(rowsAfter(t, "逐日流日总览"), where).toHaveLength(days);
          }
          if (view === "liuri") expect(rowsAfter(t, "逐时流时总览"), where).toHaveLength(12);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(80);
    });
  }
});
