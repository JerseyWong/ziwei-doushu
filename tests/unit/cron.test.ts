import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createTestDb } from "@/db/testing";
import type { Db } from "@/db/client";
import { loginAttempts } from "@/db/schema";
import { LOGIN_ATTEMPT_RETENTION_MS, LOGIN_RATE_WINDOW_MS, purgeOldLoginAttempts } from "@/lib/server/loginRequest";

let db: Db;
vi.mock("@/db/client", () => ({ getDb: () => db }));

import { GET } from "@/app/api/cron/purge/route";

const req = (auth?: string) =>
  new Request("http://localhost/api/cron/purge", { headers: auth ? { authorization: auth } : {} });

beforeEach(async () => {
  db = await createTestDb();
  vi.stubEnv("CRON_SECRET", "s3cret");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/cron/purge", () => {
  test("401 without Authorization header", async () => {
    expect((await GET(req())).status).toBe(401);
  });

  test("401 with a wrong secret", async () => {
    expect((await GET(req("Bearer nope"))).status).toBe(401);
  });

  test("401 when CRON_SECRET is unset, even for 'Bearer undefined' / 'Bearer '", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(req("Bearer undefined"))).status).toBe(401);
    expect((await GET(req("Bearer "))).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
  });

  test("deletes login attempts older than 1 day, keeps recent ones", async () => {
    const hour = 3600 * 1000;
    await db.insert(loginAttempts).values([
      { email: "old@x.com", ip: "1.1.1.1", at: new Date(Date.now() - 25 * hour) },
      { email: "old2@x.com", ip: "1.1.1.2", at: new Date(Date.now() - 48 * hour) },
      { email: "new@x.com", ip: "2.2.2.2", at: new Date(Date.now() - 23 * hour) },
    ]);
    const res = await GET(req("Bearer s3cret"));
    expect(await res.json()).toEqual({ loginAttemptsDeleted: 2 });
    const left = await db.select().from(loginAttempts);
    expect(left.map((r) => r.email)).toEqual(["new@x.com"]);
  });

  test("login attempts are kept at least as long as the rate-limit window", () => {
    expect(LOGIN_ATTEMPT_RETENTION_MS).toBe(24 * 3600 * 1000);
    expect(LOGIN_RATE_WINDOW_MS).toBeLessThanOrEqual(LOGIN_ATTEMPT_RETENTION_MS);
  });
});

test("purgeOldLoginAttempts removes the 25h-old attempt only and returns 1", async () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const hour = 3600 * 1000;
  await db.insert(loginAttempts).values([
    { email: "old@x.com", ip: "1.1.1.1", at: new Date(now.getTime() - 25 * hour) },
    { email: "new@x.com", ip: "2.2.2.2", at: new Date(now.getTime() - 1 * hour) },
  ]);
  expect(await purgeOldLoginAttempts(db, now)).toBe(1);
  expect((await db.select().from(loginAttempts)).map((r) => r.email)).toEqual(["new@x.com"]);
});
