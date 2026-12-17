import { beforeEach, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, savedCharts, sessions, users } from "@/db/schema";
import { removeAllowlist, setUserStatus } from "@/lib/server/admin";
import {
  SavedChartError,
  consentStatus,
  createChart,
  deleteChart,
  listCharts,
  savedBirthSchema,
  updateChart,
} from "@/lib/server/savedCharts";
import { handleCreate, handleDelete, handleList, handlePatch } from "@/app/api/charts/handler";
import type { AllowedUser } from "@/lib/server/session";

let db: Db;
const birth = { year: 1990, month: 5, day: 6, hour: 3, gender: "male" as const };
const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return e instanceof SavedChartError ? e.code : "other";
  }
  return "none";
};

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "u1", email: "a@x.com" },
    { id: "u2", email: "b@x.com" },
  ]);
});

const add = (label: string, extra: Record<string, unknown> = {}, uid = "u1") =>
  createChart(db, uid, { label, birth, consent: true, ...extra });

describe("同意与称呼", () => {
  test("未同意不能保存，带 consent 则记录同意时间", async () => {
    expect(await codeOf(createChart(db, "u1", { label: "我", birth }))).toBe("consent_required");
    expect(await consentStatus(db, "u1")).toBe(false);
    await add("我");
    expect(await consentStatus(db, "u1")).toBe(true);
    // 已同意后不必再带 consent
    await createChart(db, "u1", { label: "妈妈", birth });
    expect(await listCharts(db, "u1")).toHaveLength(2);
  });

  test("称呼 trim 后 1-10 字，按字符计", async () => {
    expect(await codeOf(add("   "))).toBe("invalid_label");
    expect(await codeOf(add("一二三四五六七八九十一"))).toBe("invalid_label");
    expect((await add("  😀😀😀😀😀😀😀😀😀😀 ")).label).toBe("😀😀😀😀😀😀😀😀😀😀");
    const c = await add("x");
    expect(await codeOf(updateChart(db, "u1", c.id, { label: "" }))).toBe("invalid_label");
  });
});

describe("本命盘与上限", () => {
  test("本命盘唯一，再次保存本命盘是替换而非新增，且排第一", async () => {
    await add("朋友");
    const a = await add("我", { isSelf: true });
    const b = await add("新我", { isSelf: true, birth: { ...birth, year: 1991 } });
    expect(b.id).toBe(a.id);
    const list = await listCharts(db, "u1");
    expect(list.map((c) => c.label)).toEqual(["新我", "朋友"]);
    expect(list[0].isSelf).toBe(true);
    expect(list[0].birth.year).toBe(1991);
  });

  test("常用盘最多 9 张；本命盘不占名额", async () => {
    await add("我", { isSelf: true });
    for (let i = 0; i < 9; i++) await add(`盘${i}`);
    expect(await codeOf(add("多一张"))).toBe("limit_reached");
    expect(await listCharts(db, "u1")).toHaveLength(10);
  });

  test("设为本命：原本命变常用；会超限则拒绝", async () => {
    const self = await add("我", { isSelf: true });
    const o = await add("甲");
    const r = await updateChart(db, "u1", o.id, { isSelf: true });
    expect(r.isSelf).toBe(true);
    const list = await listCharts(db, "u1");
    expect(list.map((c) => [c.label, c.isSelf])).toEqual([["甲", true], ["我", false]]);
    expect(list[1].id).toBe(self.id);

    // 9 张常用 + 本命，再把某张常用设为本命：原本命回到常用，总数仍 9，允许
    for (let i = 0; i < 8; i++) await add(`盘${i}`);
    const ok = (await listCharts(db, "u1")).find((c) => c.label === "盘0")!;
    expect((await updateChart(db, "u1", ok.id, { isSelf: true })).isSelf).toBe(true);
  });

  test("没有本命盘时，常用满 9 张后取消本命会超限", async () => {
    const self = await add("我", { isSelf: true });
    for (let i = 0; i < 9; i++) await add(`盘${i}`);
    expect(await codeOf(updateChart(db, "u1", self.id, { isSelf: false }))).toBe("limit_reached");
  });
});

describe("隔离与删除", () => {
  test("别人的 id 当 not_found", async () => {
    const c = await add("我");
    expect(await codeOf(updateChart(db, "u2", c.id, { label: "x" }))).toBe("not_found");
    expect(await codeOf(deleteChart(db, "u2", c.id))).toBe("not_found");
    expect(await listCharts(db, "u2")).toEqual([]);
    await deleteChart(db, "u1", c.id);
    expect(await listCharts(db, "u1")).toEqual([]);
  });

  test("停用账号与移出白名单时删除已保存的命盘", async () => {
    await add("我");
    await add("他", {}, "u2");
    await setUserStatus(db, "u1", "disabled");
    expect(await listCharts(db, "u1")).toEqual([]);
    expect(await listCharts(db, "u2")).toHaveLength(1);
    await db.insert(allowlist).values({ email: "b@x.com" });
    await db.insert(sessions).values({ sessionToken: "t", userId: "u2", expires: new Date("2030-01-01") });
    await removeAllowlist(db, "b@x.com");
    expect(await db.select().from(savedCharts)).toEqual([]);
  });
});

describe("birth 校验", () => {
  test("多余字段（name、longitude）被丢弃，保留 origInput 与省市", async () => {
    const parsed = savedBirthSchema.parse({
      ...birth,
      name: "张三",
      longitude: 120,
      province: "浙江",
      city: "杭州",
      origInput: { year: 1990, month: 5, day: 6, clockHour: 5, clockMinute: 30 },
    });
    expect(parsed).not.toHaveProperty("name");
    expect(parsed).not.toHaveProperty("longitude");
    const c = await add("我", { birth: parsed });
    const [row] = await db.select().from(savedCharts).where(eq(savedCharts.id, c.id));
    expect(Object.keys(row.birth as object).sort()).toEqual(
      ["city", "day", "gender", "hour", "month", "origInput", "province", "year"],
    );
  });

  test("不存在的日期、越界钟点被拒绝", () => {
    expect(savedBirthSchema.safeParse({ ...birth, month: 2, day: 30 }).success).toBe(false);
    expect(
      savedBirthSchema.safeParse({ ...birth, origInput: { year: 1990, month: 5, day: 6, clockHour: 24, clockMinute: 0 } }).success,
    ).toBe(false);
    expect(savedBirthSchema.safeParse({ ...birth, city: "x".repeat(21) }).success).toBe(false);
  });
});

describe("接口", () => {
  let user: AllowedUser | null;
  const deps = () => ({ getUser: async () => user, getDb: () => db });
  const req = (body: unknown) =>
    new Request("http://x/api/charts", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  beforeEach(() => {
    user = { userId: "u1", email: "a@x.com", isAdmin: false, dailyLimit: null };
  });

  test("未登录 401", async () => {
    user = null;
    expect((await handleList(deps())).status).toBe(401);
    expect((await handleCreate(req({}), deps())).status).toBe(401);
    expect((await handlePatch(req({}), "i", deps())).status).toBe(401);
    expect((await handleDelete("i", deps())).status).toBe(401);
  });

  test("400 / 403 / 201 / 409 / 404 / 204 与 no-store", async () => {
    expect((await handleCreate(req("not json"), deps())).status).toBe(400);
    expect((await handleCreate(req({ label: "我", birth: { ...birth, month: 2, day: 31 } }), deps())).status).toBe(400);
    expect((await handleCreate(req({ label: "我", birth }), deps())).status).toBe(403);
    expect((await handleCreate(req({ label: "   ", birth, consent: true }), deps())).status).toBe(400);

    const ok = await handleCreate(req({ label: "我", birth: { ...birth, name: "张" }, isSelf: true, consent: true }), deps());
    expect(ok.status).toBe(201);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    const { chart } = await ok.json();
    expect(chart).toMatchObject({ label: "我", isSelf: true, birth });

    const list = await (await handleList(deps())).json();
    expect(list).toMatchObject({ consented: true, maxOther: 9 });
    expect(list.charts).toHaveLength(1);

    for (let i = 0; i < 9; i++) await handleCreate(req({ label: `盘${i}`, birth }), deps());
    expect((await handleCreate(req({ label: "满", birth }), deps())).status).toBe(409);

    expect((await handlePatch(req({}), chart.id, deps())).status).toBe(400);
    expect((await handlePatch(req({ label: "新名" }), chart.id, deps())).status).toBe(200);
    expect((await handlePatch(req({ label: "x" }), "nope", deps())).status).toBe(404);
    expect((await handlePatch(req({ label: "一二三四五六七八九十一" }), chart.id, deps())).status).toBe(400);
    expect((await handleDelete("nope", deps())).status).toBe(404);
    const del = await handleDelete(chart.id, deps());
    expect(del.status).toBe(204);
    expect(del.headers.get("Cache-Control")).toBe("no-store");
  });
});
