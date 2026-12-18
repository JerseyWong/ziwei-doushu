import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, users } from "@/db/schema";
import { chartKey, encodeIds } from "@/lib/dataset/codec";
import type { DatasetQuery } from "@/lib/dataset/read";
import type { AiProvider, AiStreamInput } from "@/lib/server/ai";
import { createFakeProvider } from "@/lib/server/ai/fake";
import { acquireLock } from "@/lib/server/quota";
import type { ChatRouteDeps } from "@/lib/server/chat";
import { handleInterpret } from "@/app/api/interpret/handler";
import { handleHeming } from "@/app/api/heming/handler";

let db: Db;
let session: { user?: { id?: string; email?: string } } | null = null;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/auth", () => ({ auth: async () => session }));

import { requireAllowedUser } from "@/lib/server/session";

let q: DatasetQuery;
beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(path.join(process.cwd(), "db/dataset-schema.sql"), "utf8"));
  await pg.query("insert into paragraphs values (1,'总览正文甲'),(2,'事业正文乙')");
  await pg.query("insert into topic_texts values (1,$1),(2,$2)", [encodeIds([1]), encodeIds([2])]);
  const cols = "overview,personality,love,career,wealth,health,family,children,move,friends,home,spirit,parents";
  await pg.query(
    `insert into charts (chart_key, ms, ${cols}) values ($1,'天府',1,1,1,2,1,1,1,1,1,1,1,1,1)`,
    [chartKey({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" })],
  );
  q = (sql, params) => pg.query(sql, params as any[]) as Promise<{ rows: any[] }>;
});

const now = new Date("2026-12-15T04:00:00Z");
let calls: AiStreamInput[];

beforeEach(async () => {
  db = await createTestDb();
  session = null;
  calls = [];
  vi.stubEnv("ADMIN_EMAILS", "boss@x.com");
});

function recording(): AiProvider {
  const inner = createFakeProvider();
  return { stream: (i) => (calls.push(i), inner.stream(i)) };
}

function deps(extra: Partial<ChatRouteDeps> = {}): ChatRouteDeps {
  return {
    getUser: requireAllowedUser,
    getDb: () => db,
    getQuery: () => q,
    getProvider: recording,
    limits: () => ({ defaultLimit: 20, globalLimit: 500, adminEmails: "boss@x.com" }),
    maxOutputTokens: () => 4096,
    now: () => now,
    ...extra,
  };
}

const post = (url: string, body: unknown) =>
  new Request(`http://x${url}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const interpret = (body: unknown, d = deps()) => handleInterpret(post("/api/interpret", body), d);
const heming = (body: unknown, d = deps()) => handleHeming(post("/api/heming", body), d);

const birth = { year: 1990, month: 1, day: 1, hour: 0, gender: "male" };
const birthB = { year: 1992, month: 6, day: 15, hour: 6, gender: "female" };
const valid = { birthInfo: birth, messages: [{ role: "user", content: "我的事业如何" }] };

async function login(dailyLimit: number | null = null) {
  await db.insert(users).values({ id: "u1", email: "u1@x.com", dailyLimit });
  await db.insert(allowlist).values({ email: "u1@x.com" });
  session = { user: { id: "u1", email: "u1@x.com" } };
}

describe("POST /api/interpret", () => {
  test("未登录 401", async () => {
    expect((await interpret(valid)).status).toBe(401);
  });

  test("请求体不合法 400", async () => {
    await login();
    const cases: unknown[] = [
      "{",
      { ...valid, messages: [{ role: "user", content: "字".repeat(4001) }] },
      { ...valid, liunianYear: 1899 },
      { ...valid, liunianYear: 2101 },
      { ...valid, liunianYear: 2000.5 },
      { ...valid, messages: [] },
      { ...valid, messages: [{ role: "assistant", content: "好" }] },
      { ...valid, birthInfo: { ...birth, month: 2, day: 30 } },
      { ...valid, topic: "foo" },
      { ...valid, view: "foo" },
      { ...valid, month: 13, day: 1, hour: 0 },
      { ...valid, month: 1, day: 31, hour: 0 },
      { ...valid, month: 1, day: 1, hour: 12 },
    ];
    for (const c of cases) expect((await interpret(c)).status, JSON.stringify(c).slice(0, 80)).toBe(400);
    expect(calls).toHaveLength(0);
  });

  test("4000 字整与 liunianYear 1900 / 2100 可以通过", async () => {
    await login();
    for (const body of [
      { ...valid, messages: [{ role: "user", content: "字".repeat(4000) }] },
      { ...valid, liunianYear: 1900 },
      { ...valid, liunianYear: 2100 },
    ]) {
      const res = await interpret(body);
      expect(res.status).toBe(200);
      await res.text();
    }
  });

  test("assistant 4500 字：200，传给模型时截到 4000 字；user 4001 字仍 400", async () => {
    await login();
    const long = "答".repeat(4500);
    const res = await interpret({
      ...valid,
      messages: [
        { role: "user", content: "先问" },
        { role: "assistant", content: long },
        { role: "user", content: "再问" },
      ],
    });
    expect(res.status).toBe(200);
    await res.text();
    const sent = calls[0].messages[2];
    expect(sent.role).toBe("assistant");
    expect(sent.content).toBe("答".repeat(4000));
    const bad = await interpret({ ...valid, messages: [{ role: "user", content: "问".repeat(4001) }] });
    expect(bad.status).toBe(400);
    expect(calls).toHaveLength(1);
  });

  test("成功：SSE 流，材料含数据集的总览与所选方面", async () => {
    await login();
    const res = await interpret({ ...valid, topic: "career", view: "liunian", liunianYear: 2030 });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect((await res.text()).endsWith("data: [DONE]\n\n")).toBe(true);
    const material = calls[0].messages[0].content;
    expect(material.startsWith("【命盘材料】\n")).toBe(true);
    expect(material).toContain("总览正文甲");
    expect(material).toContain("事业正文乙");
    expect(material).toContain("2030");
    expect(calls[0].messages.at(-1)).toEqual({ role: "user", content: "我的事业如何" });
  });

  test("提问提到的其他年份自动附上流年与逐月材料", async () => {
    await login();
    const res = await interpret({ ...valid, view: "liunian", liunianYear: 2026, messages: [{ role: "user", content: "2027年每个月的事业情况" }] });
    expect(res.status).toBe(200);
    await res.text();
    const material = calls[0].messages[0].content;
    expect(material).toContain("【提问涉及的其他年份】");
    expect(material).toContain("2027 年逐月流月总览");
    expect(material).not.toContain("2026 年（丙午）〕");
  });

  test("流月：带农历月日时，材料含该月命宫与四化；不存在的闰月回落正常月", async () => {
    await login();
    const res = await interpret({ ...valid, view: "liuyue", liunianYear: 2026, month: 6, leapMonth: true, day: 30, hour: 6 });
    expect(res.status).toBe(200);
    await res.text();
    const material = calls[0].messages[0].content;
    expect(material).toContain("【流月】2026 年六月：流月命宫在");
    expect(material).toContain("流月四化");
  });

  test("最终版数据集：流年附倪师小限看法（总览 + 当前方面），大限附该步；本命不附", async () => {
    await login();
    const asked: unknown[] = [];
    const c = (s: string) => Object.fromEntries(
      ["overview", "personality", "love", "career", "wealth", "health", "family", "children", "move", "friends", "home", "spirit", "parents"]
        .map((k) => [k, `${k}-${s}`]),
    ) as any;
    const flowReading: ChatRouteDeps["flowReading"] = async (_b, r) => {
      asked.push(r);
      return r.kind === "daxian"
        ? { found: true, reading: { kind: "daxian", step: 4, age: [36, 45], palace: "福德", c: c("大限文") } }
        : { found: true, reading: { kind: "liunian", age: r.age, year: 2030, palace: "子女", stem: "庚", sihua: [], c: c("流年文") } };
    };
    let res = await interpret({ ...valid, topic: "career", view: "liunian", liunianYear: 2030 }, deps({ flowReading }));
    await res.text();
    let material = calls.at(-1)!.messages[0].content;
    expect(asked.at(-1)).toEqual({ kind: "liunian", age: 42 });
    expect(material).toContain("【数据集解读·流年（2030 年，虚岁 42，倪师小限看法：小限在本命子女宫）·命格总览】\noverview-流年文");
    expect(material).toContain("career-流年文");
    res = await interpret({ ...valid, view: "daxian", liunianYear: 2030 }, deps({ flowReading }));
    await res.text();
    material = calls.at(-1)!.messages[0].content;
    expect(asked.at(-1)).toEqual({ kind: "daxian", age: 42 });
    expect(material).toContain("大限命宫在本命福德宫）·命格总览】\noverview-大限文");
    expect(material).not.toContain("career-大限文");
    const n = asked.length;
    res = await interpret({ ...valid, view: "mingpan" }, deps({ flowReading }));
    await res.text();
    expect(asked).toHaveLength(n);
  });

  test("最终版数据集出错或超时：照常回答，不附", async () => {
    await login();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await interpret({ ...valid, view: "liunian", liunianYear: 2030 }, deps({ flowReading: async () => { throw new Error("R2 HTTP 500"); } }));
    expect(res.status).toBe(200);
    await res.text();
    expect(calls.at(-1)!.messages[0].content).not.toContain("倪师小限看法");
    info.mockRestore();
  });

  test("数据集库不可用（如缺连接串）时降级：仍回答，材料改附原话", async () => {
    await login();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const d = deps({ getQuery: () => { throw new Error("DATASET_DATABASE_URL is not set"); } });
    const res = await interpret({ ...valid, topic: "career" }, d);
    expect(res.status).toBe(200);
    expect((await res.text()).endsWith("data: [DONE]\n\n")).toBe(true);
    const material = calls[0].messages[0].content;
    expect(material).not.toContain("【数据集解读");
    expect(info.mock.calls.some((c) => String(c[0]).includes('"evt":"dataset_error"'))).toBe(true);
    info.mockRestore();
  });

  test("额度用完 429 user_limit；全站用完 429 global_limit", async () => {
    await login(0);
    const r1 = await interpret(valid);
    expect(r1.status).toBe(429);
    expect(await r1.json()).toEqual({ reason: "user_limit" });
    await db.update(users).set({ dailyLimit: null });
    const r2 = await interpret(valid, deps({ limits: () => ({ defaultLimit: 20, globalLimit: 0, adminEmails: "" }) }));
    expect(r2.status).toBe(429);
    expect(await r2.json()).toEqual({ reason: "global_limit" });
  });

  test("已有一条进行中 409", async () => {
    await login();
    await acquireLock(db, "u1", now);
    const res = await interpret(valid);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ reason: "in_progress" });
  });
});

describe("POST /api/heming", () => {
  test("未登录 401", async () => {
    expect((await heming({ birthInfoA: birth, birthInfoB: birthB })).status).toBe(401);
  });

  test("question 超过 500 字或出生信息不合法 400", async () => {
    await login();
    expect((await heming({ birthInfoA: birth, birthInfoB: birthB, question: "问".repeat(501) })).status).toBe(400);
    expect((await heming({ birthInfoA: birth })).status).toBe(400);
    expect((await heming({ birthInfoA: birth, birthInfoB: { ...birthB, hour: 12 } })).status).toBe(400);
  });

  test("成功：合盘材料 + 单条 user 消息；缺省问题为「请分析两人的合盘」", async () => {
    await login();
    const res = await heming({ birthInfoA: birth, birthInfoB: birthB });
    expect(res.status).toBe(200);
    expect((await res.text()).endsWith("data: [DONE]\n\n")).toBe(true);
    const [m0, m1, ...rest] = calls[0].messages;
    expect(rest).toEqual([]);
    expect(m0.content).toContain("【甲方盘面事实】");
    expect(m0.content).toContain("【乙方盘面事实】");
    expect(m1).toEqual({ role: "user", content: "请分析两人的合盘" });
    expect(calls[0].system).toContain("两张");

    const res2 = await heming({ birthInfoA: birth, birthInfoB: birthB, question: "我们合适吗" });
    await res2.text();
    expect(calls[1].messages.at(-1)).toEqual({ role: "user", content: "我们合适吗" });
  });

  test("额度用完 429 user_limit", async () => {
    await login(0);
    const res = await heming({ birthInfoA: birth, birthInfoB: birthB });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ reason: "user_limit" });
  });
});
