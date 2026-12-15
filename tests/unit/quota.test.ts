import { beforeEach, describe, expect, test } from "vitest";
import { createTestDb } from "@/db/testing";
import type { Db } from "@/db/client";
import { aiLock, dailyUsage, globalUsage, users } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  GLOBAL_ATTEMPT_FACTOR,
  USER_ATTEMPT_FACTOR,
  limitFor,
  refund,
  remaining,
  reserve,
  acquireLock,
  releaseLock,
} from "@/lib/server/quota";
import { nextShanghaiMidnight, shanghaiDay } from "@/lib/server/time";

const now = new Date("2026-12-10T12:00:00Z");
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values(["u1", "u2", "u3"].map((id) => ({ id, email: `${id}@x.com` })));
});

test("shanghaiDay boundary", () => {
  expect(shanghaiDay(new Date("2026-12-15T15:59:59Z"))).toBe("2026-12-15");
  expect(shanghaiDay(new Date("2026-12-15T16:00:00Z"))).toBe("2026-12-16");
  expect(nextShanghaiMidnight(new Date("2026-12-15T10:00:00Z")).toISOString()).toBe("2026-12-15T16:00:00.000Z");
  expect(nextShanghaiMidnight(new Date("2026-12-15T16:00:00Z")).toISOString()).toBe("2026-12-16T16:00:00.000Z");
});

test("per-user override beats default", () => {
  expect(limitFor({ dailyLimit: 10 }, 3)).toBe(10);
  expect(limitFor({ dailyLimit: null }, 3)).toBe(3);
});

describe("reserve", () => {
  test("up to limit then exhausted", async () => {
    for (let i = 0; i < 3; i++) expect(await reserve(db, "u1", 3, 100, now)).toBe("ok");
    expect(await reserve(db, "u1", 3, 100, now)).toBe("user_exhausted");
    expect(await remaining(db, "u1", 3, now)).toBe(0);
  });

  test("concurrent reserves never exceed limit", async () => {
    const r = await Promise.all(Array.from({ length: 10 }, () => reserve(db, "u1", 3, 100, now)));
    expect(r.filter((x) => x === "ok")).toHaveLength(3);
    expect(r.filter((x) => x === "user_exhausted")).toHaveLength(7);
  });

  test("user exhaustion rolls back the global increment", async () => {
    await reserve(db, "u1", 1, 2, now);
    expect(await reserve(db, "u1", 1, 2, now)).toBe("user_exhausted");
    // global count must still be 1, so another user can still get in
    expect(await reserve(db, "u2", 3, 2, now)).toBe("ok");
    expect(await reserve(db, "u3", 3, 2, now)).toBe("global_exhausted");
  });

  test("global limit blocks everyone and does not consume user quota", async () => {
    expect(await reserve(db, "u1", 3, 2, now)).toBe("ok");
    expect(await reserve(db, "u2", 3, 2, now)).toBe("ok");
    expect(await reserve(db, "u3", 3, 2, now)).toBe("global_exhausted");
    expect(await remaining(db, "u3", 3, now)).toBe(3);
  });

  test("non-positive limits admit nobody and touch no counters", async () => {
    expect(await reserve(db, "u1", 0, 100, now)).toBe("user_exhausted");
    expect(await reserve(db, "u1", -1, 100, now)).toBe("user_exhausted");
    expect(await reserve(db, "u1", 3, 0, now)).toBe("global_exhausted");
    expect(await reserve(db, "u1", 3, -5, now)).toBe("global_exhausted");
    expect(await db.select().from(dailyUsage)).toHaveLength(0);
    expect(await db.select().from(globalUsage)).toHaveLength(0);
    expect(await remaining(db, "u1", 3, now)).toBe(3);
  });

  test("new Beijing day resets", async () => {
    await reserve(db, "u1", 1, 100, now);
    expect(await reserve(db, "u1", 1, 100, now)).toBe("user_exhausted");
    const next = new Date("2026-12-10T16:00:00Z");
    expect(await remaining(db, "u1", 1, next)).toBe(1);
    expect(await reserve(db, "u1", 1, 100, next)).toBe("ok");
  });
});

describe("refund", () => {
  test("restores one", async () => {
    await reserve(db, "u1", 3, 100, now);
    await reserve(db, "u1", 3, 100, now);
    await refund(db, "u1", now);
    expect(await remaining(db, "u1", 3, now)).toBe(2);
  });

  test("restores global capacity too", async () => {
    await reserve(db, "u1", 3, 1, now);
    expect(await reserve(db, "u2", 3, 1, now)).toBe("global_exhausted");
    await refund(db, "u1", now);
    expect(await reserve(db, "u2", 3, 1, now)).toBe("ok");
  });

  test("never goes below zero", async () => {
    await refund(db, "u1", now);
    await reserve(db, "u1", 3, 100, now);
    await refund(db, "u1", now);
    await refund(db, "u1", now);
    expect(await remaining(db, "u1", 3, now)).toBe(3);
    expect(await reserve(db, "u1", 3, 100, now)).toBe("ok");
  });
});

describe("attempt caps (billed calls are never refunded)", () => {
  const usageRow = async (u: string) =>
    (await db.select().from(dailyUsage).where(and(eq(dailyUsage.userId, u), eq(dailyUsage.day, shanghaiDay(now)))))[0];
  const globalRow = async () => (await db.select().from(globalUsage).where(eq(globalUsage.day, shanghaiDay(now))))[0];

  test("attempt cap factors", () => {
    expect(USER_ATTEMPT_FACTOR).toBe(3);
    expect(GLOBAL_ATTEMPT_FACTOR).toBe(2);
  });

  test("refund gives back the count but not the attempt", async () => {
    await reserve(db, "u1", 3, 100, now);
    await refund(db, "u1", now);
    expect(await usageRow("u1")).toMatchObject({ count: 0, attempts: 1 });
    expect(await globalRow()).toMatchObject({ count: 0, attempts: 1 });
    expect(await remaining(db, "u1", 3, now)).toBe(3);
  });

  test("personal attempt cap trips after 3 × limit aborted attempts", async () => {
    for (let i = 0; i < 9; i++) {
      expect(await reserve(db, "u1", 3, 100, now)).toBe("ok");
      await refund(db, "u1", now);
    }
    expect(await reserve(db, "u1", 3, 100, now)).toBe("user_exhausted");
    expect(await usageRow("u1")).toMatchObject({ count: 0, attempts: 9 });
    // The rolled-back transaction did not consume global capacity or attempts.
    expect(await globalRow()).toMatchObject({ count: 0, attempts: 9 });
    expect(await remaining(db, "u1", 3, now)).toBe(0);
    // Other users are unaffected.
    expect(await reserve(db, "u2", 3, 100, now)).toBe("ok");
  });

  test("global attempt cap trips after 2 × GLOBAL_DAILY_LIMIT attempts", async () => {
    // globalLimit 2 → at most 4 billed attempts per day across everyone.
    for (const u of ["u1", "u1", "u2", "u2"]) {
      expect(await reserve(db, u, 3, 2, now)).toBe("ok");
      await refund(db, u, now);
    }
    expect(await globalRow()).toMatchObject({ count: 0, attempts: 4 });
    expect(await reserve(db, "u3", 3, 2, now)).toBe("global_exhausted");
    expect(await remaining(db, "u3", 3, now)).toBe(3);
  });

  test("attempts reset on a new Beijing day", async () => {
    for (let i = 0; i < 3; i++) {
      await reserve(db, "u1", 1, 100, now);
      await refund(db, "u1", now);
    }
    expect(await reserve(db, "u1", 1, 100, now)).toBe("user_exhausted");
    expect(await reserve(db, "u1", 1, 100, new Date("2026-12-10T16:00:00Z"))).toBe("ok");
  });
});

describe("lock", () => {
  test("lock survives midnight", async () => {
    expect(await acquireLock(db, "u1", new Date("2026-12-15T15:59:00Z"))).toBe(true);
    expect(await acquireLock(db, "u1", new Date("2026-12-15T16:01:00Z"))).toBe(false);
    expect(await acquireLock(db, "u1", new Date("2026-12-15T16:05:01Z"))).toBe(true);
  });
  test("release frees, other users independent", async () => {
    expect(await acquireLock(db, "u1", now)).toBe(true);
    expect(await acquireLock(db, "u2", now)).toBe(true);
    expect(await acquireLock(db, "u1", now)).toBe(false);
    await releaseLock(db, "u1");
    expect(await acquireLock(db, "u1", now)).toBe(true);
    expect(await db.select().from(aiLock)).toHaveLength(2);
  });
  test("concurrent acquire: exactly one wins", async () => {
    const r = await Promise.all(Array.from({ length: 5 }, () => acquireLock(db, "u1", now)));
    expect(r.filter(Boolean)).toHaveLength(1);
  });
  test("23:59:59 usage counts for the previous day, 00:00:00 restores", async () => {
    await reserve(db, "u1", 1, 100, new Date("2026-12-15T15:59:59Z"));
    expect(await remaining(db, "u1", 1, new Date("2026-12-15T15:59:59Z"))).toBe(0);
    expect(await remaining(db, "u1", 1, new Date("2026-12-15T16:00:00Z"))).toBe(1);
  });
});
