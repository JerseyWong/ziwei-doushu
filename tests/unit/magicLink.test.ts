import { createHash } from "node:crypto";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { expect, test, vi } from "vitest";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { createTestDb } from "@/db/testing";
import { hashToken, issueMagicLink, MAGIC_LINK_MAX_AGE } from "@/lib/server/magicLink";
import { blockSignin, isSigninPath } from "@/lib/server/authRoute";

test("hashToken equals Auth.js core formula sha256(token+secret) hex", async () => {
  const expected = createHash("sha256").update("tok" + "sec").digest("hex");
  expect(await hashToken("tok", "sec")).toBe(expected);
});

test("issued link is accepted by the adapter's useVerificationToken, once", async () => {
  const db = await createTestDb();
  const adapter = DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  });
  const now = new Date();
  const link = await issueMagicLink(adapter, {
    email: "a@x.com",
    callbackUrl: "/chart",
    secret: "s3cret",
    siteUrl: "https://ziwei.example",
    now,
  });
  const u = new URL(link);
  expect(u.origin + u.pathname).toBe("https://ziwei.example/api/auth/callback/resend");
  expect(u.searchParams.get("email")).toBe("a@x.com");
  expect(u.searchParams.get("callbackUrl")).toBe("https://ziwei.example/chart");
  const raw = u.searchParams.get("token")!;
  // Exactly what core's callback computes before calling useVerificationToken.
  const coreHash = createHash("sha256").update(`${raw}s3cret`).digest("hex");
  const used = await adapter.useVerificationToken!({ identifier: "a@x.com", token: coreHash });
  expect(used?.identifier).toBe("a@x.com");
  expect(used!.expires.getTime()).toBe(now.getTime() + MAGIC_LINK_MAX_AGE * 1000);
  expect(await adapter.useVerificationToken!({ identifier: "a@x.com", token: coreHash })).toBeNull();
});

test("signin paths are 404, other auth routes pass through", async () => {
  const inner = vi.fn(async () => new Response("ok"));
  const h = blockSignin(inner);
  for (const p of [
    "/api/auth/signin/resend",
    "/api/auth/signin",
    "/api/auth/signin/",
    "/api/auth//signin/resend",
    "/api/auth/SignIn/resend",
    "/api/auth/%73ignin/resend",
  ]) {
    expect(isSigninPath(p)).toBe(true);
    expect((await h(new Request(`https://x.test${p}`, { method: "POST" }))).status).toBe(404);
  }
  expect(inner).not.toHaveBeenCalled();
  for (const p of ["/api/auth/callback/resend", "/api/auth/csrf", "/api/auth/session", "/api/auth/signout"]) {
    expect((await h(new Request(`https://x.test${p}`))).status).toBe(200);
  }
  expect(inner).toHaveBeenCalledTimes(4);
});
