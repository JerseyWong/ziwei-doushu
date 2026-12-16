import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/db/client";
import { accounts, allowlist, sessions, users, verificationTokens } from "@/db/schema";
import { createTestDb } from "@/db/testing";
import { deliverLogin, resolveAuthSecret, resolveSiteUrl } from "@/lib/server/loginDelivery";

describe("resolveSiteUrl", () => {
  test("SITE_URL wins", () =>
    expect(resolveSiteUrl({ SITE_URL: "https://a.com", VERCEL_URL: "b.vercel.app" })).toBe("https://a.com"));
  test("vercel production uses production URL", () =>
    expect(
      resolveSiteUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "p.com", VERCEL_URL: "d.vercel.app" }),
    ).toBe("https://p.com"));
  test("vercel preview uses VERCEL_URL", () =>
    expect(resolveSiteUrl({ VERCEL_ENV: "preview", VERCEL_URL: "d.vercel.app" })).toBe("https://d.vercel.app"));
  test("development falls back to localhost", () =>
    expect(resolveSiteUrl({ NODE_ENV: "development" })).toBe("http://localhost:3000"));
  test("production with nothing is null", () => expect(resolveSiteUrl({ NODE_ENV: "production" })).toBeNull());
});

describe("resolveAuthSecret", () => {
  test("AUTH_SECRET, then NEXTAUTH_SECRET, else null", () => {
    expect(resolveAuthSecret({ AUTH_SECRET: "a", NEXTAUTH_SECRET: "b" })).toBe("a");
    expect(resolveAuthSecret({ NEXTAUTH_SECRET: "b" })).toBe("b");
    expect(resolveAuthSecret({})).toBeNull();
  });
});

describe("deliverLogin", () => {
  let db: Db;
  let adapter: ReturnType<typeof DrizzleAdapter>;
  const env = { SITE_URL: "https://t.example", AUTH_SECRET: "s", ADMIN_EMAILS: "" };
  beforeEach(async () => {
    db = await createTestDb();
    adapter = DrizzleAdapter(db, {
      usersTable: users,
      accountsTable: accounts,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  test("sends for an eligible user", async () => {
    await db.insert(allowlist).values({ email: "a@x.com" });
    const sendEmail = vi.fn().mockResolvedValue(undefined);
    await deliverLogin({ db, adapter, env, sendEmail }, "a@x.com", "/chart");
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][1]).toContain("https://t.example/api/auth/callback/resend");
  });

  test("skips disabled but allowlisted user", async () => {
    await db.insert(allowlist).values({ email: "d@x.com" });
    await db.insert(users).values({ id: "d", email: "d@x.com", status: "disabled" });
    const sendEmail = vi.fn();
    await deliverLogin({ db, adapter, env, sendEmail }, "d@x.com", "/chart");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(await db.select().from(verificationTokens)).toHaveLength(0);
  });

  test("missing site URL or secret logs and skips without throwing", async () => {
    await db.insert(allowlist).values({ email: "a@x.com" });
    const sendEmail = vi.fn();
    await deliverLogin({ db, adapter, env: { ...env, SITE_URL: undefined, NODE_ENV: "production" }, sendEmail }, "a@x.com", "/chart");
    await deliverLogin({ db, adapter, env: { ...env, AUTH_SECRET: undefined }, sendEmail }, "a@x.com", "/chart");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  test("email failure is caught", async () => {
    await db.insert(allowlist).values({ email: "a@x.com" });
    const sendEmail = vi.fn().mockRejectedValue(new Error("Invalid `to` field: a@x.com"));
    await expect(deliverLogin({ db, adapter, env, sendEmail }, "a@x.com", "/chart")).resolves.toBeUndefined();
    // 日志只记错误名，不带可能含收件邮箱的错误消息
    expect(console.error).toHaveBeenCalledWith("login email failed", "Error");
    expect(JSON.stringify((console.error as any).mock.calls)).not.toContain("a@x.com");
  });
});
