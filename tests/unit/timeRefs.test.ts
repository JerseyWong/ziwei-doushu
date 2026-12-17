import { describe, expect, test } from "vitest";
import { generateChart } from "@/lib/ziwei/algorithm";
import { momentFromDate, type FlowMoment } from "@/lib/ziwei/flow";
import { flowHighlights } from "@/lib/ziwei/flowHighlights";
import { SCENARIOS, scenarioOf, viewOfScenario } from "@/lib/ziwei/scenario";
import { detectTimeTarget, momentFromSolar, solarOfLunar, yearsInText } from "@/lib/ziwei/timeRefs";

const NOW = new Date(2026, 11, 18, 12); // 2026-12-18
const today = momentFromDate(NOW);
const liunian2026 = { view: "liunian" as const, moment: today };

describe("timeRefs", () => {
  test("yearsInText 认数字年份与今年/明年/大后年", () => {
    expect(yearsInText("2027 年和明年、大后年", 2026)).toEqual([2027, 2027, 2029]);
    expect(yearsInText("后年怎样", 2026)).toEqual([2028]);
    expect(yearsInText("电话 120345", 2026)).toEqual([]);
  });

  test("solarOfLunar / momentFromSolar 互为往返；查无此日返回 null", () => {
    const s = solarOfLunar(2026, 1, false, 1)!;
    expect(s).toEqual({ year: 2026, month: 2, day: 17 });
    expect(momentFromSolar(s.year, s.month, s.day)).toMatchObject({ year: 2026, month: 1, leap: false, day: 1 });
    expect(solarOfLunar(2026, 1, true, 1)).toBeNull();
  });

  test("明年 → 流年切到下一年；同一年不切", () => {
    const t = detectTimeTarget("明年事业如何？", liunian2026, NOW)!;
    expect(t.view).toBe("liunian");
    expect(t.moment.year).toBe(2027);
    expect(t.label).toBe("2027 流年");
    expect(detectTimeTarget("今年事业如何？", liunian2026, NOW)).toBeNull();
  });

  test("今天/明天 → 流日；下个月 → 流月", () => {
    const d = detectTimeTarget("明天适合签约吗", liunian2026, NOW)!;
    expect(d.view).toBe("liuri");
    expect(d.moment).toEqual({ ...momentFromDate(new Date(2026, 11, 19, 12)), hour: today.hour });
    const m = detectTimeTarget("下个月感情怎样", liunian2026, NOW)!;
    expect(m.view).toBe("liuyue");
    expect(m.moment.month === today.month && m.moment.leap === today.leap).toBe(false);
  });

  test("在流月下说「这个月」或提当年，不切盘", () => {
    const cur = { view: "liuyue" as const, moment: { year: 2026, month: 3, leap: false, day: 1, hour: 6 } };
    expect(detectTimeTarget("这个月要注意什么", cur, NOW)).toBeNull();
    expect(detectTimeTarget("2026 年三月运势怎么样？", cur, NOW)).toBeNull();
  });

  test("这十年 → 大限；没有时间词 → null", () => {
    expect(detectTimeTarget("这十年事业怎样", liunian2026, NOW)?.view).toBe("daxian");
    expect(detectTimeTarget("我适合什么工作", liunian2026, NOW)).toBeNull();
  });
});

describe("scenario", () => {
  test("五个场景与运限层互相对应；小限归流年、流时归流日", () => {
    expect(SCENARIOS.map((s) => s.title)).toEqual(["本命盘", "大限", "流年", "流月", "流日"]);
    expect(scenarioOf("xiaoxian")).toBe("liunian");
    expect(scenarioOf("liushi")).toBe("liuri");
    expect(viewOfScenario("natal")).toBe("mingpan");
  });
});

describe("flowHighlights 运限要点", () => {
  const chart = generateChart({ year: 1990, month: 6, day: 15, hour: 4, gender: "male" });
  const m: FlowMoment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };

  test("本命盘没有运限要点", () => {
    expect(flowHighlights(chart, "mingpan", m)).toBeNull();
  });

  test("流年：命宫、四化齐全，逐月 12 或 13 行且当月高亮", () => {
    const h = flowHighlights(chart, "liunian", m)!;
    expect(h.ming).toMatch(/^流年命宫在.（本命.+宫/);
    expect(h.transforms.map((t) => t.hua)).toEqual(["禄", "权", "科", "忌"]);
    for (const t of h.transforms) if (t.palace) expect(t.text).toMatch(/：/);
    expect(h.rows.length).toBeGreaterThanOrEqual(12);
    expect(h.rows.filter((r) => r.current)).toHaveLength(1);
    expect(h.rows.every((r) => r.view === "liuyue")).toBe(true);
  });

  test("大限：逐年 10 行左右，点开为流年", () => {
    const h = flowHighlights(chart, "daxian", m)!;
    expect(h.rows.length).toBeGreaterThanOrEqual(9);
    expect(h.rows.every((r) => r.view === "liunian")).toBe(true);
    expect(h.rows.some((r) => r.moment.year === 2026 && r.current)).toBe(true);
  });

  test("流日：十二时辰；叠宫提醒不重复", () => {
    const h = flowHighlights(chart, "liuri", m)!;
    expect(h.rows).toHaveLength(12);
    expect(new Set(h.overlaps).size).toBe(h.overlaps.length);
  });
});
