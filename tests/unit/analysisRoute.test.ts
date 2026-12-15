import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, dailyUsage, users } from "@/db/schema";
import { chartKey, encodeIds } from "@/lib/dataset/codec";
import type { DatasetQuery } from "@/lib/dataset/read";
import { handleAnalysis } from "@/app/api/analysis/handler";

let db: Db;
let session: { user?: { id?: string; email?: string } } | null = null;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/auth", () => ({ auth: async () => session }));

import { requireAllowedUser } from "@/lib/server/session";

let q: DatasetQuery;
beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(path.join(process.cwd(), "db/dataset-schema.sql"), "utf8"));
  await pg.query("insert into paragraphs values (1,'甲'),(2,'乙')");
  await pg.query("insert into topic_texts values (1,$1)", [encodeIds([1, 2])]);
  const cols = "overview,personality,love,career,wealth,health,family,children,move,friends,home,spirit,parents";
  await pg.query(
    `insert into charts (chart_key, ms, ${cols}) values ($1,'紫微',1,1,1,1,1,1,1,1,1,1,1,1,1)`,
    [chartKey({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" })],
  );
  q = (sql, params) => pg.query(sql, params as any[]) as Promise<{ rows: any[] }>;
});

beforeEach(async () => {
  db = await createTestDb();
  session = null;
  vi.stubEnv("ADMIN_EMAILS", "boss@x.com");
});

const call = (body: unknown) =>
  handleAnalysis(
    new Request("http://x/api/analysis", { method: "POST", body: JSON.stringify(body) }),
    { getUser: requireAllowedUser, getQuery: () => q },
  );
const valid = { birthInfo: { year: 1990, month: 1, day: 1, hour: 0, gender: "male" }, topic: "overview" };

async function login() {
  await db.insert(users).values({ id: "u1", email: "u1@x.com" });
  await db.insert(allowlist).values({ email: "u1@x.com" });
  session = { user: { id: "u1", email: "u1@x.com" } };
}

describe("POST /api/analysis", () => {
  test("未登录 401", async () => {
    expect((await call(valid)).status).toBe(401);
  });
  test("已登录但不在白名单 401", async () => {
    await db.insert(users).values({ id: "u9", email: "u9@x.com" });
    session = { user: { id: "u9", email: "u9@x.com" } };
    expect((await call(valid)).status).toBe(401);
  });
  test("非法 topic 与非法 JSON 400", async () => {
    await login();
    expect((await call({ ...valid, topic: "foo" })).status).toBe(400);
    const bad = await handleAnalysis(new Request("http://x", { method: "POST", body: "{" }), {
      getUser: requireAllowedUser,
      getQuery: () => q,
    });
    expect(bad.status).toBe(400);
  });
  test("登录后 200，带缓存头，且不动 daily_usage", async () => {
    await login();
    const res = await call(valid);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=86400");
    expect(await res.json()).toEqual({ found: true, topic: "overview", text: "甲\n\n乙" });
    expect(await db.select().from(dailyUsage)).toEqual([]);
  });
  test("越界与闰月策略", async () => {
    await login();
    expect(await (await call({ ...valid, birthInfo: { ...valid.birthInfo, year: 1949 } })).json()).toEqual({
      found: false,
      reason: "out_of_range",
    });
    expect(
      await (await call({ ...valid, birthInfo: { ...valid.birthInfo, leapMonthPolicy: "next-month" } })).json(),
    ).toEqual({ found: false, reason: "not_found" });
  });
});
