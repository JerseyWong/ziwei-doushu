import type { Adapter } from "next-auth/adapters";
import type { Db } from "@/db/client";
import { canSignIn } from "@/lib/server/allowlist";
import { issueMagicLink } from "@/lib/server/magicLink";

type Env = Record<string, string | undefined>;

/** Base URL for login links: SITE_URL, else Vercel's URLs, else localhost in development. */
export function resolveSiteUrl(env: Env): string | null {
  if (env.SITE_URL) return env.SITE_URL;
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  if (env.NODE_ENV === "development") return "http://localhost:3000";
  return null;
}

/** Same lookup order as Auth.js. */
export function resolveAuthSecret(env: Env): string | null {
  return env.AUTH_SECRET || env.NEXTAUTH_SECRET || null;
}

/**
 * Runs after the response: re-checks eligibility, issues the token and emails the link.
 * Never throws; every failure is logged so the visible response stays uniform.
 */
export async function deliverLogin(
  deps: {
    db: Db;
    adapter: Pick<Adapter, "createVerificationToken">;
    env: Env;
    sendEmail: (to: string, url: string) => Promise<void>;
  },
  email: string,
  callbackUrl: string,
): Promise<void> {
  try {
    const { db, adapter, env } = deps;
    if (!(await canSignIn(db, email, env.ADMIN_EMAILS ?? ""))) return;
    const siteUrl = resolveSiteUrl(env);
    if (!siteUrl) {
      console.error("login email skipped: SITE_URL is not set and no Vercel URL is available");
      return;
    }
    const secret = resolveAuthSecret(env);
    if (!secret) {
      console.error("login email skipped: AUTH_SECRET is not set");
      return;
    }
    const url = await issueMagicLink(adapter, { email, callbackUrl, secret, siteUrl });
    await deps.sendEmail(email, url);
  } catch (err) {
    // 只记错误名：邮件服务商的报错消息常含收件邮箱。
    console.error("login email failed", err instanceof Error ? err.name : typeof err);
  }
}
