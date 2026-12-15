import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, dailyUsage, users } from "@/db/schema";
import { shanghaiDay } from "@/lib/server/time";

let db: Db;
let session: { user?: { id?: string; email?: string } } | null = null;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/auth", () => ({ auth: async () => session }));

import { GET } from "@/app/api/quota/route";

beforeEach(async () => {
  db = await createTestDb();
  session = null;
  vi.stubEnv("ADMIN_EMAILS", "boss@x.com");
  vi.stubEnv("DAILY_MESSAGE_LIMIT", "");
});

describe("GET /api/quota", () => {
  test("logged out", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ loggedIn: false });
  });

  test("logged in with 3 used: remaining 17 of 20", async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
    await db.insert(allowlist).values({ email: "u1@x.com" });
    await db.insert(dailyUsage).values({ userId: "u1", day: shanghaiDay(new Date()), count: 3, attempts: 3 });
    session = { user: { id: "u1", email: "u1@x.com" } };
    expect(await (await GET()).json()).toEqual({ loggedIn: true, remaining: 17, limit: 20, isAdmin: false });
  });

  test("admin flag and per-user limit", async () => {
    await db.insert(users).values({ id: "b", email: "boss@x.com", dailyLimit: 50 });
    session = { user: { id: "b", email: "boss@x.com" } };
    expect(await (await GET()).json()).toEqual({ loggedIn: true, remaining: 50, limit: 50, isAdmin: true });
  });

  test("disabled or removed user is treated as logged out", async () => {
    await db.insert(users).values({ id: "u2", email: "u2@x.com", status: "disabled" });
    await db.insert(allowlist).values({ email: "u2@x.com" });
    session = { user: { id: "u2", email: "u2@x.com" } };
    expect(await (await GET()).json()).toEqual({ loggedIn: false });
  });
});
