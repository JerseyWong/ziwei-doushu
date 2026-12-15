import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { allowlist, users } from "@/db/schema";

export function normalizeEmail(s: string): string {
  return s.trim().toLowerCase();
}

/** `adminEmails` is a comma-separated list (the ADMIN_EMAILS env var). */
export function isAdmin(email: string, adminEmails: string): boolean {
  const e = normalizeEmail(email);
  if (!e) return false;
  return adminEmails
    .split(",")
    .map(normalizeEmail)
    .filter(Boolean)
    .includes(e);
}

/** Admins, or anyone listed in the allowlist table. */
export async function isAllowed(db: Db, email: string, adminEmails: string): Promise<boolean> {
  const e = normalizeEmail(email);
  if (!e) return false;
  if (isAdmin(e, adminEmails)) return true;
  const rows = await db.select({ email: allowlist.email }).from(allowlist).where(eq(allowlist.email, e)).limit(1);
  return rows.length > 0;
}

export type ActiveUser = {
  id: string;
  email: string | null;
  status: "active" | "disabled";
  dailyLimit: number | null;
};

/** Reads the user fresh from the database on every call (no caching). */
export async function getActiveUser(db: Db, userId: string): Promise<ActiveUser | null> {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
      dailyLimit: users.dailyLimit,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Whether this email may start or finish a login: allowlisted or admin, and not a
 * disabled existing user. A new allowlisted email with no user row yet is allowed.
 */
export async function canSignIn(db: Db, email: string, adminEmails: string): Promise<boolean> {
  const e = normalizeEmail(email);
  if (!e || !(await isAllowed(db, e, adminEmails))) return false;
  const rows = await db.select({ status: users.status }).from(users).where(eq(users.email, e)).limit(1);
  return rows[0]?.status !== "disabled";
}
