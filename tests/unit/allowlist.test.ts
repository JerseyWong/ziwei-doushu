import { beforeEach, describe, expect, test } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, users } from "@/db/schema";
import { canSignIn, getActiveUser, isAdmin, isAllowed, normalizeEmail } from "@/lib/server/allowlist";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("normalizeEmail", () => {
  test("trims and lowercases", () => expect(normalizeEmail("  A@B.Com ")).toBe("a@b.com"));
});

describe("isAdmin", () => {
  test("matches normalised entries in a comma list", () => {
    expect(isAdmin("Boss@X.com", " a@x.com , boss@x.com ")).toBe(true);
    expect(isAdmin("other@x.com", "boss@x.com")).toBe(false);
  });
  test("empty list has no admins", () => {
    expect(isAdmin("a@x.com", "")).toBe(false);
    expect(isAdmin("", "")).toBe(false);
  });
});

describe("isAllowed", () => {
  test("admin is allowed without allowlist row", async () => {
    expect(await isAllowed(db, "Boss@x.com", "boss@x.com")).toBe(true);
  });
  test("allowlisted email is allowed (case-insensitive)", async () => {
    await db.insert(allowlist).values({ email: "a@x.com" });
    expect(await isAllowed(db, " A@X.com", "")).toBe(true);
  });
  test("unknown email is not allowed", async () => {
    expect(await isAllowed(db, "z@x.com", "boss@x.com")).toBe(false);
  });
});

describe("getActiveUser", () => {
  test("returns user fields every call, including disabled status", async () => {
    await db.insert(users).values({ id: "u1", email: "a@x.com", dailyLimit: 7 });
    expect(await getActiveUser(db, "u1")).toEqual({
      id: "u1",
      email: "a@x.com",
      status: "active",
      dailyLimit: 7,
    });
    await db.insert(users).values({ id: "u2", email: "b@x.com", status: "disabled" });
    expect((await getActiveUser(db, "u2"))?.status).toBe("disabled");
  });
  test("missing user is null", async () => {
    expect(await getActiveUser(db, "nope")).toBeNull();
  });
});

describe("canSignIn", () => {
  test("false for non-allowlisted", async () => {
    expect(await canSignIn(db, "z@x.com", "")).toBe(false);
  });
  test("false for disabled existing user even if allowlisted", async () => {
    await db.insert(allowlist).values({ email: "d@x.com" });
    await db.insert(users).values({ id: "d", email: "d@x.com", status: "disabled" });
    expect(await canSignIn(db, "D@x.com", "")).toBe(false);
  });
  test("true for admin without any row", async () => {
    expect(await canSignIn(db, "boss@x.com", "boss@x.com")).toBe(true);
  });
  test("true for allowlisted new user with no user row", async () => {
    await db.insert(allowlist).values({ email: "n@x.com" });
    expect(await canSignIn(db, "n@x.com", "")).toBe(true);
  });
});
