import { describe, expect, test } from "vitest";
import { generateChart } from "@/lib/ziwei/algorithm";
import {
  flowLayer,
  flowPalaceShort,
  liuRiBranch,
  liuYueBranch,
  momentFromDate,
  stepDaXian,
  stepDay,
  stepHour,
  stepMonth,
  stepYear,
  type FlowMoment,
} from "@/lib/ziwei/flow";
import { getDaXianIndexForYear } from "@/lib/ziwei/yunxian-context";
import type { ZiweiChart } from "@/lib/ziwei/types";

describe("倪师《天纪》P37 斗君例", () => {
  test("五月午时生、戌年：正月在子宫，二月在丑宫，初一与当月同宫", () => {
    const chart = {
      lunarInfo: { lunarYear: 1990, lunarMonth: 5, lunarDay: 10, isLeapMonth: false, yearStem: 6, yearBranch: 6 },
      birthInfo: { hour: 6, gender: "male" },
    } as unknown as ZiweiChart;
    const base: FlowMoment = { year: 2030, month: 1, leap: false, day: 1, hour: 0 }; // 2030 庚戌
    expect(liuYueBranch(chart, base)).toBe(0);
    expect(liuYueBranch(chart, { ...base, month: 2 })).toBe(1);
    expect(liuRiBranch(chart, { ...base, month: 2 })).toBe(1);
    expect(liuRiBranch(chart, { ...base, month: 2, day: 3 })).toBe(3);
  });
});

describe("时间游标步进", () => {
  test("月份跨年与闰月：2025 年六月 → 闰六月 → 七月；腊月 → 次年正月", () => {
    const m: FlowMoment = { year: 2025, month: 6, leap: false, day: 30, hour: 6 };
    const a = stepMonth(m, 1);
    expect(a).toMatchObject({ year: 2025, month: 6, leap: true, day: 29 });
    expect(stepMonth(a, 1)).toMatchObject({ year: 2025, month: 7, leap: false });
    expect(stepMonth({ ...m, month: 12, day: 1 }, 1)).toMatchObject({ year: 2026, month: 1, leap: false });
    expect(stepMonth({ ...m, year: 2026, month: 1, day: 1 }, -1)).toMatchObject({ year: 2025, month: 12 });
  });

  test("闰月跨到没有闰月的年份时回落到同名正常月", () => {
    expect(stepYear({ year: 2025, month: 6, leap: true, day: 5, hour: 0 }, 1)).toMatchObject({ year: 2026, month: 6, leap: false });
  });

  test("日、时进位", () => {
    const m: FlowMoment = { year: 2026, month: 1, leap: false, day: 1, hour: 11 };
    expect(stepDay(m, -1)).toMatchObject({ year: 2025, month: 12 });
    expect(stepHour(m, 1)).toMatchObject({ day: 2, hour: 0 });
    expect(stepHour({ ...m, hour: 0 }, -1)).toMatchObject({ year: 2025, month: 12, hour: 11 });
  });

  test("公历 23 点算次日子时", () => {
    const m = momentFromDate(new Date(2026, 11, 16, 23, 30));
    const next = momentFromDate(new Date(2026, 11, 17, 0, 30));
    expect(m).toEqual(next);
    expect(m.hour).toBe(0);
  });

  test("大限步进跳到目标大限首年，两端不越界", () => {
    const chart = generateChart({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" });
    const m: FlowMoment = { year: 2026, month: 3, leap: false, day: 10, hour: 0 };
    const i = getDaXianIndexForYear(chart, 2026);
    const next = stepDaXian(chart, m, 1);
    expect(getDaXianIndexForYear(chart, next.year)).toBe(i + 1);
    expect(next.year - chart.lunarInfo.lunarYear + 1).toBe(chart.daXians[i + 1].startAge);
    const last = { ...m, year: chart.lunarInfo.lunarYear + chart.daXians.at(-1)!.startAge - 1 };
    expect(stepDaXian(chart, last, 1)).toEqual(last);
  });
});

describe("运限层", () => {
  const chart = generateChart({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" });
  const m: FlowMoment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };

  test("各层命宫在自身宫简称为「X命」，逆数一宫为「X兄」", () => {
    for (const view of ["daxian", "xiaoxian", "liunian", "liuyue", "liuri", "liushi"] as const) {
      const layer = flowLayer(chart, view, m)!;
      expect(layer.mingBranch).not.toBeNull();
      expect(flowPalaceShort(layer, layer.mingBranch!)).toBe(`${layer.tag}命`);
      expect(flowPalaceShort(layer, (layer.mingBranch! + 11) % 12)).toBe(`${layer.tag}兄`);
      expect(Object.keys(layer.overlay)).toHaveLength(4);
    }
  });

  test("本命无运限层；出生前的小限为空", () => {
    expect(flowLayer(chart, "mingpan", m)).toBeNull();
    expect(flowLayer(chart, "xiaoxian", { ...m, year: 1980 })!.mingBranch).toBeNull();
  });
});
