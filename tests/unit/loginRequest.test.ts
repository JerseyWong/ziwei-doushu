import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { allowlist, loginAttempts } from "@/db/schema";
import { requestLogin, safeCallbackUrl } from "@/lib/server/loginRequest";

let db: Db;
const now = new Date("2026-12-10T12:00:00Z");
beforeEach(async () => {
  db = await createTestDb();
});

const input = (over: Partial<{ email: string; ip: string; callbackUrl: string }> = {}) => ({
  email: "x@y.com",
  ip: "1.1.1.1",
  callbackUrl: "/chart",
  ...over,
});

describe("requestLogin", () => {
  test("non-allowlisted gets same result and no email", async () => {
    const send = vi.fn();
    expect(await requestLogin(db, { send, adminEmails: "", now }, input())).toBe("sent_or_ignored");
    expect(send).not.toHaveBeenCalled();
  });

  test("allowlisted gets email with normalised address and callbackUrl", async () => {
    await db.insert(allowlist).values({ email: "x@y.com" });
    const send = vi.fn().mockResolvedValue(undefined);
    const r = await requestLogin(db, { send, adminEmails: "", now }, input({ email: " X@Y.com " }));
    expect(r).toBe("sent_or_ignored");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("x@y.com", "/chart");
  });

  test("admin gets email without allowlist row", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    await requestLogin(db, { send, adminEmails: "x@y.com", now }, input());
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("send failure does not change the response", async () => {
    await db.insert(allowlist).values({ email: "x@y.com" });
    const send = vi.fn().mockRejectedValue(new Error("Invalid `to` field: x@y.com"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await requestLogin(db, { send, adminEmails: "", now }, input())).toBe("sent_or_ignored");
    // 日志只记错误名，不带可能含收件邮箱的错误消息
    expect(err).toHaveBeenCalledWith("login email failed", "Error");
    expect(JSON.stringify(err.mock.calls)).not.toContain("x@y.com");
    err.mockRestore();
  });

  test("invalid email is reported and not recorded or sent", async () => {
    const send = vi.fn();
    expect(await requestLogin(db, { send, adminEmails: "", now }, input({ email: "nope" }))).toBe(
      "invalid_email",
    );
    expect(send).not.toHaveBeenCalled();
    expect(await db.select().from(loginAttempts)).toHaveLength(0);
  });

  test("6th attempt within an hour per email is rate limited", async () => {
    const send = vi.fn();
    for (let i = 0; i < 5; i++) {
      expect(
        await requestLogin(db, { send, adminEmails: "", now }, input({ ip: `9.9.9.${i}` })),
      ).toBe("sent_or_ignored");
    }
    expect(await requestLogin(db, { send, adminEmails: "", now }, input({ ip: "9.9.9.9" }))).toBe(
      "rate_limited",
    );
  });

  test("6th attempt within an hour per ip is rate limited", async () => {
    const send = vi.fn();
    for (let i = 0; i < 5; i++) {
      expect(
        await requestLogin(db, { send, adminEmails: "", now }, input({ email: `u${i}@y.com` })),
      ).toBe("sent_or_ignored");
    }
    expect(
      await requestLogin(db, { send, adminEmails: "", now }, input({ email: "u9@y.com" })),
    ).toBe("rate_limited");
  });

  test("rate limited attempts do not send email", async () => {
    await db.insert(allowlist).values({ email: "x@y.com" });
    const send = vi.fn().mockResolvedValue(undefined);
    for (let i = 0; i < 6; i++) await requestLogin(db, { send, adminEmails: "", now }, input());
    expect(send).toHaveBeenCalledTimes(5);
  });

  test("attempts older than an hour do not count", async () => {
    const old = new Date(now.getTime() - 61 * 60 * 1000);
    await db
      .insert(loginAttempts)
      .values(Array.from({ length: 5 }, () => ({ email: "x@y.com", ip: "1.1.1.1", at: old })));
    const send = vi.fn();
    expect(await requestLogin(db, { send, adminEmails: "", now }, input())).toBe("sent_or_ignored");
  });
});

describe("safeCallbackUrl", () => {
  test("accepts same-site paths", () => {
    expect(safeCallbackUrl("/chart?y=1990")).toBe("/chart?y=1990");
  });
  test.each(["//evil.com", "/\\evil.com", "https://evil.com", "evil", "", null, undefined])(
    "rejects %s",
    (v) => expect(safeCallbackUrl(v as string | null | undefined)).toBe("/"),
  );
});

test("不在白名单的邮箱与在白名单的返回同一结果", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  await db.insert(allowlist).values({ email: "y@a.com" });
  const a = await requestLogin(db, { send, adminEmails: "", now }, input({ email: "x@a.com", ip: "2.2.2.2" }));
  const b = await requestLogin(db, { send, adminEmails: "", now }, input({ email: "y@a.com", ip: "3.3.3.3" }));
  expect(a).toBe("sent_or_ignored");
  expect(b).toBe("sent_or_ignored");
});

test("safeCallbackUrl 拒绝站外地址", () => {
  expect(safeCallbackUrl("https://evil.com/x")).toBe("/");
  expect(safeCallbackUrl("/chart?y=1990")).toBe("/chart?y=1990");
});

describe("safeCallbackUrl control characters", () => {
  test.each(["/\t/evil.com", "/\n/evil.com", "/a\rb"])("rejects %j", (v) =>
    expect(safeCallbackUrl(v)).toBe("/"),
  );
});
