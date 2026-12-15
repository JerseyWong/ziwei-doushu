import { describe, expect, test } from "vitest";
import type { BirthFormState } from "@/components/BirthForm";
import { generateChart, type LunarMonthPolicy } from "@/lib/ziwei/algorithm";
import { formToBirthInfo } from "@/lib/ziwei/share";
import type { ZiweiChart } from "@/lib/ziwei/types";
import { birthInfoSchema, chartFromBirthInfo } from "@/lib/server/birth";

function form(p: Partial<BirthFormState>): BirthFormState {
  return {
    name: "", year: "1990", month: "1", day: "1", clockHour: "12", clockMinute: "0", unknownTime: false,
    province: "北京市", city: "北京", longitude: 116.4, gender: "male", ...p,
  };
}

// 前端：表单 → formToBirthInfo（真太阳时、晚子时换日）→ generateChart(info, 页面选的闰月口径)
// 服务器：chart.birthInfo 经 JSON 往返 → birthInfoSchema → chartFromBirthInfo
const cases: Array<[string, BirthFormState, LunarMonthPolicy | undefined]> = [
  ["北京 23:30 晚子时换日", form({ year: "1995", month: "3", day: "10", clockHour: "23", clockMinute: "30" }), undefined],
  ["喀什 75.9° 凌晨真太阳时跨回前一日", form({ year: "2000", month: "6", day: "15", clockHour: "0", clockMinute: "30", province: "新疆维吾尔自治区", city: "喀什", longitude: 75.9, gender: "female" }), undefined],
  ["喀什 75.9° 次日 01:40 跨日", form({ year: "2001", month: "12", day: "31", clockHour: "1", clockMinute: "40", province: "新疆维吾尔自治区", city: "喀什", longitude: 75.9 }), undefined],
  ["1990 闰五月上半月 · 默认口径", form({ year: "1990", month: "7", day: "1", clockHour: "10" }), undefined],
  ["1990 闰五月上半月 · 归下月", form({ year: "1990", month: "7", day: "1", clockHour: "10" }), "next-month"],
  ["1990 闰五月下半月 · 归本月", form({ year: "1990", month: "7", day: "15", clockHour: "10", gender: "female" }), "prev-month"],
  ["1990 闰五月下半月 · 原月", form({ year: "1990", month: "7", day: "15", clockHour: "10" }), "origin-month"],
  ["1990 闰五月下半月 · 分半", form({ year: "1990", month: "7", day: "15", clockHour: "10" }), "split"],
  ["1988 夏令时期间 00:40", form({ year: "1988", month: "7", day: "20", clockHour: "0", clockMinute: "40" }), undefined],
  ["时辰不详", form({ year: "1975", month: "11", day: "8", unknownTime: true, province: "", city: "" }), undefined],
];

function palaceView(c: ZiweiChart) {
  return [...c.palaces]
    .sort((a, b) => a.branch - b.branch)
    .map((p) => ({
      branch: p.branch,
      name: p.name,
      major: p.stars.filter((s) => s.type === "major").map((s) => s.name),
      sihua: p.stars.filter((s) => s.siHua).map((s) => `${s.name}化${s.siHua}`),
    }));
}

describe("前端起盘与服务器重新起盘逐宫一致", () => {
  for (const [label, f, policy] of cases) {
    test(label, () => {
      const front = generateChart(formToBirthInfo(f), policy ? { leapMonth: policy } : undefined);
      const wire = JSON.parse(JSON.stringify({ birthInfo: front.birthInfo })).birthInfo;
      const server = chartFromBirthInfo(birthInfoSchema.parse(wire));
      expect(server.mingGongBranch).toBe(front.mingGongBranch);
      expect(server.shenGongBranch).toBe(front.shenGongBranch);
      expect(server.wuxingJuName).toBe(front.wuxingJuName);
      expect(palaceView(server)).toEqual(palaceView(front));
    });
  }

  test("样本确实覆盖跨日与闰月口径差异", () => {
    const late = formToBirthInfo(cases[0][1]);
    expect([late.month, late.day]).toEqual([3, 11]);
    const kashgar = formToBirthInfo(cases[1][1]);
    expect([kashgar.month, kashgar.day]).toEqual([6, 14]);
    const leap = (p: LunarMonthPolicy) =>
      palaceView(generateChart(formToBirthInfo(cases[3][1]), { leapMonth: p }));
    expect(leap("next-month")).not.toEqual(leap("prev-month"));
  });
});

describe("birthInfoSchema", () => {
  const ok = { year: 1990, month: 1, day: 1, hour: 0, gender: "male" };
  test("接受合法输入并丢弃多余字段", () => {
    expect(birthInfoSchema.parse({ ...ok, name: "张三", longitude: 116.4 })).toEqual(ok);
    expect(birthInfoSchema.parse({ ...ok, leapMonthPolicy: "next-month" }).leapMonthPolicy).toBe("next-month");
  });
  test("拒绝非法值", () => {
    for (const bad of [
      { ...ok, hour: 12 }, { ...ok, gender: "x" }, { ...ok, month: 13 }, { ...ok, day: 0 },
      { ...ok, month: 2, day: 30 }, { ...ok, year: 1899 }, { ...ok, year: 2101 }, { ...ok, year: 1990.5 },
      { ...ok, leapMonthPolicy: "foo" },
    ])
      expect(birthInfoSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
