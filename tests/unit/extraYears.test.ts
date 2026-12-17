import { expect, test } from "vitest";
import { chartFromBirthInfo } from "@/lib/server/birth";
import { buildMaterial } from "@/lib/server/grounding/prompt";
import { checkStars } from "@/lib/server/grounding/starCheck";
import { extraYearsFor, yearsInText } from "@/lib/server/grounding/years";

const c = chartFromBirthInfo({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" });
const user = (content: string) => ({ role: "user" as const, content });
const base = { currentYear: 2026, selectedYear: 2026, view: "liunian" as const, birthLunarYear: c.lunarInfo.lunarYear };

test("识别公历年份与今年/明年/后年/去年/前年/大后年", () => {
  expect(yearsInText("2027年每个月的事业情况", 2026)).toEqual([2027]);
  expect(yearsInText("明年和后年哪个好？大后年呢，去年呢", 2026)).toEqual([2027, 2028, 2029, 2025]);
  expect(yearsInText("电话 13800138000，房号 12027", 2026)).toEqual([]);
});

test("所选流年已覆盖的年份不重复补；本命/大限档仍补；最多两个；越界不补", () => {
  expect(extraYearsFor({ ...base, messages: [user("2026年和2027年每月如何")] })).toEqual([2027]);
  expect(extraYearsFor({ ...base, view: "mingpan", messages: [user("2026年怎样")] })).toEqual([2026]);
  expect(extraYearsFor({ ...base, messages: [user("2027、2028、2029 年")] })).toEqual([2027, 2028]);
  expect(extraYearsFor({ ...base, messages: [user("1950年和2150年")] })).toEqual([]);
});

test("追问不带年份时沿用上一问的年份，新提问优先", () => {
  const messages = [user("2027年每个月的事业情况"), { role: "assistant" as const, content: "材料只有 2026 年" }, user("数据补全了吗？")];
  expect(extraYearsFor({ ...base, messages })).toEqual([2027]);
  expect(extraYearsFor({ ...base, messages: [user("2028年呢"), user("那2029年")] })).toEqual([2029, 2028]);
});

test("材料附上提问年份的流年、小限、大限十二宫与逐月流月", () => {
  const m = buildMaterial({ chart: c, view: "liunian", liunianYear: 2026, extraYears: [2027], datasetTexts: {} });
  const extra = m.slice(m.indexOf("【提问涉及的其他年份】"));
  expect(extra).toContain("〔2027 年（丁未）〕");
  expect(extra).toContain("【流年】2027");
  expect(extra).toContain("【小限】");
  expect(extra).toContain("【大限】");
  expect(extra).toContain("流年四化（丁干）");
  expect(extra).toContain("2027 年逐月流月总览（共 12 个月）");
  expect(extra).not.toMatch(/undefined|NaN/);
  expect(buildMaterial({ chart: c, view: "liunian", liunianYear: 2026, datasetTexts: {} })).not.toContain("【提问涉及的其他年份】");
});

test("星曜核对：宫名与星之间隔着另一句四化时不误报，直接说错仍报", () => {
  const offStar = ["太阴", "紫微", "天机"].find((s) => !c.palaces.find((p) => p.name === "官禄")!.stars.some((x) => x.name === s))!;
  expect(checkStars(`本命官禄宫自化忌与${offStar}化忌的磨砺`, c)).toEqual([]);
  expect(checkStars(`官禄宫坐${offStar}`, c).map((x) => x.star)).toEqual([offStar]);
});
