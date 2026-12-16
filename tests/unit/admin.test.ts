import { beforeEach, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, dailyUsage, globalUsage, sessions, users } from "@/db/schema";
import {
  addAllowlist,
  removeAllowlist,
  setUserLimit,
  setUserStatus,
  usageSummary,
} from "@/lib/server/admin";
import { getActiveUser } from "@/lib/server/allowlist";

const NOW = new Date("2026-12-10T08:00:00Z");
const ADMINS = "boss@x.com";
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
});

const emails = async () => (await db.select().from(allowlist)).map((r) => r.email).sort();

describe("addAllowlist", () => {
  test("bulk add parses, dedupes, reports invalid", async () => {
    expect(await addAllowlist(db, "A@x.com, b@y.com\nnot-an-email a@x.com")).toEqual({
      added: ["a@x.com", "b@y.com"],
      invalid: ["not-an-email"],
    });
    expect(await emails()).toEqual(["a@x.com", "b@y.com"]);
  });

  test("already-listed emails are not reported twice and do not error", async () => {
    await addAllowlist(db, "a@x.com");
    const r = await addAllowlist(db, "a@x.com;b@x.com");
    expect(r.added).toContain("b@x.com");
    expect(await emails()).toEqual(["a@x.com", "b@x.com"]);
  });

  test("empty input adds nothing", async () => {
    expect(await addAllowlist(db, "  \n ,")).toEqual({ added: [], invalid: [] });
  });
});

describe("removeAllowlist", () => {
  test("removes the email and signs out a matching user", async () => {
    await db.insert(allowlist).values([{ email: "a@x.com" }, { email: "b@x.com" }]);
    await db.insert(users).values({ id: "ua", email: "a@x.com" });
    await db.insert(sessions).values({ sessionToken: "t1", userId: "ua", expires: new Date("2027-01-01") });
    await removeAllowlist(db, " A@X.com ", ADMINS);
    expect(await emails()).toEqual(["b@x.com"]);
    expect(await db.select().from(sessions)).toHaveLength(0);
    expect((await db.select().from(users)).map((u) => u.id)).toEqual(["ua"]);
  });

  test("works when no user exists yet", async () => {
    await db.insert(allowlist).values({ email: "a@x.com" });
    await removeAllowlist(db, "a@x.com", ADMINS);
    expect(await emails()).toEqual([]);
  });

  test("refuses to remove an admin", async () => {
    await db.insert(allowlist).values({ email: "boss@x.com" });
    await expect(removeAllowlist(db, "Boss@x.com", ADMINS)).rejects.toThrow("admin_protected");
    expect(await emails()).toEqual(["boss@x.com"]);
  });
});

describe("setUserLimit", () => {
  beforeEach(async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
  });
  const limit = async () => (await db.select().from(users).where(eq(users.id, "u1")))[0].dailyLimit;

  test("limit bounds", async () => {
    for (const bad of [-1, 1001, 1.5, Number.NaN]) {
      await expect(setUserLimit(db, "u1", bad)).rejects.toThrow("invalid_limit");
    }
    expect(await limit()).toBeNull();
  });

  test("accepts 0, 1000 and null (restore default)", async () => {
    await setUserLimit(db, "u1", 0);
    expect(await limit()).toBe(0);
    await setUserLimit(db, "u1", 1000);
    expect(await limit()).toBe(1000);
    await setUserLimit(db, "u1", null);
    expect(await limit()).toBeNull();
  });
});

describe("setUserStatus", () => {
  test("disable marks the user disabled and signs the user out; enable restores", async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
    await db.insert(allowlist).values({ email: "u1@x.com" });
    await db.insert(sessions).values({ sessionToken: "t1", userId: "u1", expires: new Date("2027-01-01") });

    await setUserStatus(db, "u1", "disabled", ADMINS);
    expect((await getActiveUser(db, "u1"))?.status).toBe("disabled");
    expect(await db.select().from(sessions)).toHaveLength(0);

    await setUserStatus(db, "u1", "active", ADMINS);
    expect((await getActiveUser(db, "u1"))?.status).toBe("active");
  });

  test("refuses to disable an admin", async () => {
    await db.insert(users).values({ id: "b", email: "Boss@x.com" });
    await expect(setUserStatus(db, "b", "disabled", ADMINS)).rejects.toThrow("admin_protected");
    expect((await db.select().from(users))[0].status).toBe("active");
  });

  test("rejects an unknown status", async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
    await expect(setUserStatus(db, "u1", "banned" as never, ADMINS)).rejects.toThrow("invalid_status");
  });
});

describe("usageSummary", () => {
  test("usage summary counts last 7 Beijing days", async () => {
    await db.insert(users).values([
      { id: "u1", email: "u1@x.com", dailyLimit: 5 },
      { id: "u2", email: "u2@x.com", status: "disabled" },
    ]);
    await db.insert(dailyUsage).values([
      { userId: "u1", day: "2026-12-10", count: 2 }, // today
      { userId: "u1", day: "2026-12-04", count: 3 }, // 6 days ago: in
      { userId: "u1", day: "2026-12-03", count: 9 }, // 7 days ago: out
      { userId: "u2", day: "2026-12-09", count: 1 },
    ]);
    await db.insert(globalUsage).values([
      { day: "2026-12-10", count: 7 },
      { day: "2026-12-09", count: 50 },
    ]);
    const s = await usageSummary(db, NOW);
    expect(s.todayGlobal).toBe(7);
    const by = Object.fromEntries(s.users.map((u) => [u.email, u]));
    expect(by["u1@x.com"]).toMatchObject({ status: "active", dailyLimit: 5, today: 2, last7Days: 5, signedIn: true });
    expect(by["u2@x.com"]).toMatchObject({ status: "disabled", dailyLimit: null, today: 0, last7Days: 1 });
  });

  test("今日已用按北京时间日期计", async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
    await db.insert(dailyUsage).values([
      { userId: "u1", day: "2026-12-10", count: 4 },
      { userId: "u1", day: "2026-12-11", count: 1 },
    ]);
    // UTC 12-10 15:59 = 北京 12-10 23:59；UTC 12-10 16:00 = 北京 12-11 00:00
    expect((await usageSummary(db, new Date("2026-12-10T15:59:00Z"))).users[0]).toMatchObject({ today: 4 });
    expect((await usageSummary(db, new Date("2026-12-10T16:00:00Z"))).users[0]).toMatchObject({ today: 1, last7Days: 5 });
  });

  test("includes allowlisted emails that have not signed in", async () => {
    await db.insert(users).values({ id: "u1", email: "u1@x.com" });
    await db.insert(allowlist).values([{ email: "u1@x.com" }, { email: "new@x.com" }]);
    const s = await usageSummary(db, NOW);
    expect(s.users.map((u) => u.email)).toEqual(["new@x.com", "u1@x.com"]);
    expect(s.users[0]).toMatchObject({ signedIn: false, userId: null, today: 0, last7Days: 0, dailyLimit: null });
    expect(s.todayGlobal).toBe(0);
  });
});
