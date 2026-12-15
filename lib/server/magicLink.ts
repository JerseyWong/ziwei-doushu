import type { Adapter } from "next-auth/adapters";

/** Link lifetime in seconds (Auth.js's own default is 24h; we use a shorter 1h). */
export const MAGIC_LINK_MAX_AGE = 60 * 60;

/** Same as @auth/core's createHash: hex SHA-256 of `${token}${secret}`. */
export async function hashToken(token: string, secret: string): Promise<string> {
  const data = new TextEncoder().encode(`${token}${secret}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Same as @auth/core's randomString(32): 32 random bytes as hex. */
export function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Mirrors @auth/core sendToken: stores identifier=email and token=hash(token+secret)
 * through the adapter, and returns the link `/api/auth/callback/resend?callbackUrl&token&email`
 * that the stock callback route accepts.
 */
export async function issueMagicLink(
  adapter: Pick<Adapter, "createVerificationToken">,
  opts: { email: string; callbackUrl: string; secret: string; siteUrl: string; now?: Date },
): Promise<string> {
  const token = randomToken();
  const expires = new Date((opts.now ?? new Date()).getTime() + MAGIC_LINK_MAX_AGE * 1000);
  await adapter.createVerificationToken!({
    identifier: opts.email,
    token: await hashToken(token, opts.secret),
    expires,
  });
  const base = new URL("/api/auth/callback/resend", opts.siteUrl);
  base.search = new URLSearchParams({
    callbackUrl: new URL(opts.callbackUrl, opts.siteUrl).toString(),
    token,
    email: opts.email,
  }).toString();
  return base.toString();
}
