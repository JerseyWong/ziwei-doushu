import { describe, expect, test } from "vitest";
import { chartFromBirthInfo } from "@/lib/server/birth";
import { chartFacts } from "@/lib/server/grounding/facts";
import { pickQuotes } from "@/lib/server/grounding/quotes";
import { checkStars, starFootnote } from "@/lib/server/grounding/starCheck";
import { buildHemingMaterial, buildMaterial, buildSystemPrompt } from "@/lib/server/grounding/prompt";

const b = { year: 1990, month: 1, day: 1, hour: 0, gender: "male" as const };
const c = chartFromBirthInfo(b);
const palaceOf = (star: string) => c.palaces.find((p) => p.stars.some((s) => s.name === star))!.name;
const count = (s: string, sub: string) => s.split(sub).length - 1;

describe("盘面事实", () => {
  test("盘面事实含命宫主星与五行局", () => {
    const t = chartFacts(c, { view: "mingpan", liunianYear: 2026 });
    expect(t).toContain("天府"); // 数据集同盘 ms = 天府
    expect(t).toContain(c.wuxingJuName);
  });
  test("含十二宫、四柱、生年四化、自化、借星、大限与流年四化", () => {
    const t = chartFacts(c, { view: "liunian", liunianYear: 2026 });
    for (const p of c.palaces) expect(t).toContain(p.name);
    expect(t).toContain("己巳 丙子 丙寅 戊子");
    expect(t).toContain("武曲化禄");
    expect(t).toContain("借对宫");
    expect(t).toContain("2026 年（丙午）");
    expect(t).toContain("流年四化：天同化禄、天机化权、文昌化科、廉贞化忌");
    expect(t).toContain("2026 年所属大限：子女宫（戌），32–41 岁");
    expect(t).toContain("大限四化（甲干）");
  });
  test("流月：起法说明、大限/流年/流月十二宫与四化、当月逐日总览", () => {
    const moment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };
    const t = chartFacts(c, { view: "liuyue", liunianYear: 2026, moment });
    expect(t).toContain("运限起法（本站排盘口径");
    expect(t).toMatch(/【流月】2026 年三月：流月命宫在[子丑寅卯辰巳午未申酉戌亥]（本命.+宫）/);
    for (const label of ["大限", "流年", "流月"]) {
      expect(t).toContain(`${label}十二宫：${label}命宫在`);
      expect(t).toMatch(new RegExp(`${label}四化（[甲乙丙丁戊己庚辛壬癸]干）：`));
    }
    expect(t).not.toContain("交友宫");
    expect(t).toContain("2026 年三月逐日流日总览");
  });
  test("流日 / 流时 / 小限各有对应段；流月不带月日时则只到流年", () => {
    const moment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };
    expect(chartFacts(c, { view: "liuri", liunianYear: 2026, moment })).toContain("【流日】2026 年三月十五：流日命宫在");
    expect(chartFacts(c, { view: "liushi", liunianYear: 2026, moment })).toContain("【流时】2026 年三月十五午时：流时命宫在");
    expect(chartFacts(c, { view: "xiaoxian", liunianYear: 2026 })).toContain("【小限】2026 年 · 虚岁 38：小限命宫在");
    const noMoment = chartFacts(c, { view: "liuyue", liunianYear: 2026 });
    expect(noMoment).not.toContain("【流月】");
    expect(noMoment).toContain("流年四化");
  });
});

describe("盘面材料", () => {
  test("有数据集文字时附两段且不附原话", () => {
    const m = buildMaterial({
      chart: c, view: "mingpan", liunianYear: 2026,
      datasetTexts: { overview: "OV", topic: { key: "love", text: "LOVE" } },
    });
    expect(m).toContain("OV");
    expect(m).toContain("LOVE");
    expect(m).not.toContain("《天纪》");
    expect(m).toContain("府相朝垣"); // 命中的格局
    expect(m).toContain("命宫概要");
  });
  test("overview 与 topic 相同时只附一次", () => {
    const m = buildMaterial({
      chart: c, view: "mingpan", liunianYear: 2026,
      datasetTexts: { overview: "OV", topic: { key: "overview", text: "OV" } },
    });
    expect(count(m, "OV")).toBe(1);
  });
  test("范围外附原话，且稳定", () => {
    const m1 = buildMaterial({ chart: c, view: "mingpan", liunianYear: 2026, datasetTexts: {} });
    expect(m1).toContain("《天纪》");
    expect(buildMaterial({ chart: c, view: "mingpan", liunianYear: 2026, datasetTexts: {} })).toBe(m1);
  });
  test("合盘材料含双方盘面、夫妻宫断语与方法论", () => {
    const d = chartFromBirthInfo({ year: 1992, month: 6, day: 15, hour: 6, gender: "female" });
    const m = buildHemingMaterial(c, d);
    expect(m).toContain("甲方");
    expect(m).toContain("乙方");
    expect(m).toContain("武曲"); // 甲方夫妻宫主星
    expect(m).toContain("合盘分析核心框架");
    expect(m).toContain("《天纪》");
    expect(buildHemingMaterial(c, d)).toBe(m);
  });
  test("系统提示词覆盖设计 5.5 第 5 条", () => {
    const p = buildSystemPrompt();
    for (const k of ["只依据", "出处", "不要编造", "不要与盘面事实矛盾", "倾向", "健康", "法律", "投资", "专业人士", "不足",
      "不要用 Markdown 标题", "**【小标题】**", "「· 」", "1500 字", "3000 字", "流年子女宫", "倪师在《天纪》里讲过", "不要写集数、时间码", "心理援助热线"])
      expect(p, k).toContain(k);
  });
});

describe("原话检索", () => {
  test("条数上限、带出处、稳定", () => {
    const r = pickQuotes(["天府", "命宫", "化忌"]);
    expect(r.quotes.length).toBeGreaterThan(0);
    expect(r.quotes.length).toBeLessThanOrEqual(12);
    expect(r.classics.length).toBeLessThanOrEqual(6);
    for (const q of r.quotes) expect(q).toMatch(/《天纪》\d+[上下] \d{2}:\d{2}:\d{2}/);
    expect(pickQuotes(["天府", "命宫", "化忌"])).toEqual(r);
  });
  test("关键词越多命中越靠前", () => {
    const r = pickQuotes(["天府", "命宫"]);
    expect(r.quotes[0]).toContain("天府");
  });
  test("无关键词时为空", () => {
    expect(pickQuotes([])).toEqual({ quotes: [], classics: [] });
  });
});

describe("星曜核对", () => {
  test("星—宫说法", () => {
    // 1990-01-01 子时男：命宫天府（丑）
    expect(checkStars("你的命宫有天府，主稳重", c)).toEqual([]);
    const wrong = checkStars("你的命宫坐紫微。", c);
    expect(wrong).toHaveLength(1);
    expect(wrong[0].star).toBe("紫微");
    expect(wrong[0].claimed).toBe("命宫");
    expect(wrong[0].actual).toBe(palaceOf("紫微"));
    expect(checkStars("命宫很好。紫微在别处", c)).toEqual([]); // 不跨句号
    expect(starFootnote(wrong)).toContain("请以命盘为准");
    expect(starFootnote([])).toBe("");
  });
  test("交友宫等同仆役，宫名需带宫字", () => {
    expect(checkStars("交友宫有天梁", c)).toEqual([]);
    expect(checkStars("交友宫有紫微", c)).toEqual([{ star: "紫微", claimed: "仆役", actual: palaceOf("紫微") }]);
    expect(checkStars("和父母关系好，紫微星主尊贵", c)).toEqual([]);
  });
  test("空宫借对宫不算错", () => {
    // 财帛空宫，借福德（紫微、贪狼）
    expect(checkStars("财帛宫借来紫微贪狼", c)).toEqual([]);
  });
  test("同一 (星, 宫) 只记一次，按首次出现排序", () => {
    const r = checkStars("夫妻宫有天府！命宫有紫微；夫妻宫天府很旺", c);
    expect(r.map((x) => [x.star, x.claimed])).toEqual([["天府", "夫妻"], ["紫微", "命宫"]]);
  });
  test("只认指定星曜，大限、流年宫位不按本命核对", () => {
    expect(checkStars("命宫有红鸾", c)).toEqual([]);
    expect(checkStars("大限命宫有紫微", c)).toEqual([]);
    expect(checkStars("流年命宫见紫微", c)).toEqual([]);
  });
  test("常见字不触发否定或关系判断", () => {
    const zw = { star: "紫微", claimed: "命宫", actual: palaceOf("紫微") };
    expect(checkStars("你的命宫会有紫微坐守", c)).toEqual([zw]);
    expect(checkStars("命宫非常适合紫微这类星", c)).toEqual([zw]);
  });
  test("否定与会照、对宫说法不记", () => {
    expect(checkStars("紫微不在命宫", c)).toEqual([]);
    expect(checkStars("命宫没有紫微", c)).toEqual([]);
    expect(checkStars("命宫对宫是紫微", c)).toEqual([]);
    expect(checkStars("命宫三方会照紫微", c)).toEqual([]);
  });
  test("无、照、拱、夹、不落、三合、假设与比喻说法不记（命宫天府，紫微不在命宫）", () => {
    for (const s of [
      "命宫无紫微",
      "紫微照命宫",
      "紫微遥照命宫",
      "紫微拱命宫",
      "命宫被紫微与擎羊所夹",
      "紫微不落命宫",
      "紫微不居命宫",
      "紫微不守命宫",
      "紫微不临命宫",
      "紫微与命宫三合",
      "若紫微在命宫则更好",
      "如果命宫有紫微就更稳",
      "像紫微坐命宫的人",
      "命宫坐紫微之人多半稳重",
      "命宫借对宫紫微",
    ])
      expect(checkStars(s, c), s).toEqual([]);
  });
  test("真说错的仍要报：「无论」「借助」不当作否定或借星", () => {
    const zw = { star: "紫微", claimed: "命宫", actual: palaceOf("紫微") };
    expect(checkStars("命宫的紫微对你影响不大", c)).toEqual([zw]);
    expect(checkStars("命宫无论如何有紫微坐守", c)).toEqual([zw]);
    expect(checkStars("命宫借助紫微的力量", c)).toEqual([zw]);
    expect(checkStars("命宫借此紫微坐守", c)).toEqual([zw]);
  });
  test("同一分句有多个宫时，星在其中一宫即不算错", () => {
    expect(checkStars("命宫天府与福德宫紫微相呼应", c)).toEqual([]);
  });
  test("脚注格式", () => {
    expect(starFootnote([{ star: "紫微", claimed: "命宫", actual: "福德" }])).toBe(
      "\n\n<small>注：上文说紫微在命宫，但你的命盘上紫微在福德宫，请以命盘为准。</small>",
    );
    expect(
      starFootnote([
        { star: "紫微", claimed: "命宫", actual: "福德" },
        { star: "天府", claimed: "夫妻", actual: "命宫" },
      ]),
    ).toBe(
      "\n\n<small>注：上文说紫微在命宫，但你的命盘上紫微在福德宫，请以命盘为准；上文说天府在夫妻宫，但你的命盘上天府在命宫，请以命盘为准。</small>",
    );
  });
});
