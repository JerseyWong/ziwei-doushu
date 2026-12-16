import { and, eq, gt, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { loginAttempts } from "@/db/schema";
import { isAllowed, normalizeEmail } from "@/lib/server/allowlist";

export type LoginResult = "sent_or_ignored" | "rate_limited" | "invalid_email";

export type LoginDeps = {
  send: (email: string, callbackUrl: string) => Promise<void>;
  adminEmails: string;
  now: Date;
};

/** Rate-limit window for sign-in attempts per email and per IP. */
export const LOGIN_RATE_WINDOW_MS = 60 * 60 * 1000;
/** Sign-in attempts (email + IP) are deleted after this long; must cover the rate-limit window. */
export const LOGIN_ATTEMPT_RETENTION_MS = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Only same-site absolute paths are allowed as post-login destinations. */
export function safeCallbackUrl(url: string | null | undefined): string {
  if (
    typeof url === "string" &&
    url.startsWith("/") &&
    !url.startsWith("//") &&
    !url.startsWith("/\\") &&
    !/[\t\r\n]/.test(url)
  ) {
    return url;
  }
  return "/";
}

/**
 * Records the attempt, applies per-email and per-IP rate limits, and sends a login email
 * only to allowlisted addresses. The result is identical for listed and unlisted emails.
 */
export async function requestLogin(
  db: Db,
  deps: LoginDeps,
  input: { email: string; ip: string; callbackUrl: string },
): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email) || email.length > 254) return "invalid_email";

  await db.insert(loginAttempts).values({ email, ip: input.ip, at: deps.now });

  const since = new Date(deps.now.getTime() - LOGIN_RATE_WINDOW_MS);
  const [row] = await db
    .select({
      byEmail: sql<number>`count(*) filter (where ${loginAttempts.email} = ${email})`.mapWith(Number),
      byIp: sql<number>`count(*) filter (where ${loginAttempts.ip} = ${input.ip})`.mapWith(Number),
    })
    .from(loginAttempts)
    .where(
      and(
        gt(loginAttempts.at, since),
        or(eq(loginAttempts.email, email), eq(loginAttempts.ip, input.ip)),
      ),
    );
  if (row.byEmail > MAX_ATTEMPTS || row.byIp > MAX_ATTEMPTS) return "rate_limited";

  if (await isAllowed(db, email, deps.adminEmails)) {
    try {
      await deps.send(email, input.callbackUrl);
    } catch (err) {
      // Never let a delivery failure leak whether the address was listed.
      // 只记错误名：邮件服务商的报错消息常含收件邮箱。
      console.error("login email failed", err instanceof Error ? err.name : typeof err);
    }
  }
  return "sent_or_ignored";
}

/** Deletes sign-in attempts older than LOGIN_ATTEMPT_RETENTION_MS; returns how many. */
export async function purgeOldLoginAttempts(db: Db, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - LOGIN_ATTEMPT_RETENTION_MS);
  const deleted = await db.delete(loginAttempts).where(lt(loginAttempts.at, cutoff)).returning({ id: loginAttempts.id });
  return deleted.length;
}
