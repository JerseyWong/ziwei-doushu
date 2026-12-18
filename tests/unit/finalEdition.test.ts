import { describe, expect, test } from "vitest";
import { zstdCompressSync } from "node:zlib";
import {
  clearFinalEditionCache, finalEditionKey, readFlowReading, shiftYears, type FinalEditionChart,
} from "@/lib/dataset/finalEdition";
import { handleFlowReading } from "@/app/api/flow-reading/handler";
import type { AllowedUser } from "@/lib/server/session";

const TOPICS = ["overview", "personality", "love", "career", "wealth", "health", "family",
  "children", "move", "friends", "home", "spirit", "parents"] as const;
const topics = (s: string) => Object.fromEntries(TOPICS.map((t) => [t, `${t}:${s}`])) as any;

const sample: FinalEditionChart = {
  k: "00-01-01-0-male",
  refSolar: "1984-02-02",
  daxian: [
    { step: 1, age: [6, 15], b: 2, palace: "命宫", c: topics("6–15 岁") },
    { step: 2, age: [16, 25], b: 3, palace: "父母", c: topics("2011 年（28 岁）与 2009 年") },
  ],
  liunian: [
    { age: 38, b: 0, palace: "子女", stem: "辛", sihua: ["巨门", "太阳", "文曲", "文昌"], c: topics("2021 年你虚岁 38，第二年（2022 年）；1100 年不动") },
  ],
};
const bytes = new Uint8Array(zstdCompressSync(Buffer.from(JSON.stringify(sample))));
const keys: string[] = [];
const fetcher = async (k: string) => { keys.push(k); return bytes; };

describe("finalEditionKey", () => {
  test("1984-02-02 子时男 = 甲子正月初一", () => {
    expect(finalEditionKey({ year: 1984, month: 2, day: 2, hour: 0, gender: "male" })).toEqual({ key: "00-01-01-0-male", lunarYear: 1984 });
  });
  test("六十年后同一张盘，农历生年差 60", () => {
    const a = finalEditionKey({ year: 2044, month: 1, day: 30, hour: 5, gender: "female" });
    expect(a.key).toBe("00-01-01-5-female");
    expect(a.lunarYear).toBe(2044);
  });
  test("闰月按盘上口径折算", () => {
    // 2023 闰二月十六（公历 2023-04-06）：split 归下月 → 三月十六
    expect(finalEditionKey({ year: 2023, month: 4, day: 6, hour: 0, gender: "male", leapMonthPolicy: "split" }).key).toBe("39-03-16-0-male");
    expect(finalEditionKey({ year: 2023, month: 4, day: 6, hour: 0, gender: "male", leapMonthPolicy: "prev-month" }).key).toBe("39-02-16-0-male");
  });
});

describe("shiftYears", () => {
  test("只平移参考生年起 125 年内、后接「年」的四位数", () => {
    expect(shiftYears("2021 年和2022年，1100 年，2021-01", 60, 1984)).toBe("2081 年和2082年，1100 年，2021-01");
    expect(shiftYears("2021 年", -60, 1984)).toBe("1961 年");
    expect(shiftYears("2021 年", 0, 1984)).toBe("2021 年");
  });
});

describe("readFlowReading", () => {
  test("大限按虚岁取步，流年按虚岁取，年份平移", async () => {
    clearFinalEditionCache();
    const b = { year: 2044, month: 1, day: 30, hour: 0, gender: "male" as const };
    const d = await readFlowReading(b, { kind: "daxian", age: 20 }, fetcher);
    expect(d).toMatchObject({ found: true, reading: { kind: "daxian", step: 2, age: [16, 25], palace: "父母" } });
    if (d.found) expect(d.reading.c.overview).toBe("overview:2071 年（28 岁）与 2069 年");
    const y = await readFlowReading(b, { kind: "liunian", age: 38 }, fetcher);
    expect(y).toMatchObject({ found: true, reading: { kind: "liunian", age: 38, year: 2081, palace: "子女", stem: "辛" } });
    if (y.found) expect(y.reading.c.love).toBe("love:2081 年你虚岁 38，第二年（2082 年）；1100 年不动");
  });
  test("同一张盘第二次读走缓存", async () => {
    clearFinalEditionCache();
    keys.length = 0;
    const b = { year: 1984, month: 2, day: 2, hour: 0, gender: "male" as const };
    await readFlowReading(b, { kind: "liunian", age: 38 }, fetcher);
    await readFlowReading(b, { kind: "daxian", age: 10 }, fetcher);
    expect(keys).toEqual(["00-01-01-0-male"]);
  });
  test("超出范围、童限、对象不存在", async () => {
    clearFinalEditionCache();
    const b = { year: 1984, month: 2, day: 2, hour: 0, gender: "male" as const };
    expect(await readFlowReading(b, { kind: "liunian", age: 101 }, fetcher)).toEqual({ found: false, reason: "out_of_range" });
    expect(await readFlowReading(b, { kind: "daxian", age: 3 }, fetcher)).toEqual({ found: false, reason: "out_of_range" });
    expect(await readFlowReading(b, { kind: "liunian", age: 39 }, fetcher)).toEqual({ found: false, reason: "out_of_range" });
    clearFinalEditionCache();
    expect(await readFlowReading(b, { kind: "liunian", age: 38 }, async () => null)).toEqual({ found: false, reason: "not_found" });
  });
});

describe("POST /api/flow-reading", () => {
  const user = { id: "u1", email: "u1@x.com" } as unknown as AllowedUser;
  const valid = { birthInfo: { year: 1984, month: 2, day: 2, hour: 0, gender: "male" }, kind: "liunian", age: 38 };
  const call = (body: unknown, o: { user?: AllowedUser | null; configured?: boolean; fetcher?: typeof fetcher } = {}) =>
    handleFlowReading(new Request("http://x/api/flow-reading", { method: "POST", body: JSON.stringify(body) }), {
      getUser: async () => (o.user === undefined ? user : o.user),
      configured: () => o.configured ?? true,
      fetcher: o.fetcher ?? fetcher,
    });

  test("未登录 401", async () => {
    expect((await call(valid, { user: null })).status).toBe(401);
  });
  test("参数不对 400", async () => {
    expect((await call({ ...valid, age: 0 })).status).toBe(400);
    expect((await call({ ...valid, kind: "liuyue" })).status).toBe(400);
  });
  test("未配置 R2 时返回 not_configured", async () => {
    expect(await (await call(valid, { configured: false })).json()).toEqual({ found: false, reason: "not_configured" });
  });
  test("正常返回解读", async () => {
    clearFinalEditionCache();
    const r = await call(valid);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ found: true, reading: { kind: "liunian", age: 38, year: 2021 } });
  });
  test("R2 出错 502", async () => {
    clearFinalEditionCache();
    const r = await call(valid, { fetcher: async () => { throw new Error("boom"); } });
    expect(r.status).toBe(502);
  });
});
