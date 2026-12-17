import { eq, gte, inArray, lte, and, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { allowlist, dailyUsage, globalUsage, savedCharts, sessions, users } from "@/db/schema";
import { isAdmin, normalizeEmail } from "@/lib/server/allowlist";
import { shanghaiDay } from "@/lib/server/time";

/** Thrown for input the admin page must reject; `message` is a stable code mapped to Chinese text by the admin page. */
export class AdminError extends Error {
  constructor(readonly code: "admin_protected" | "invalid_limit" | "invalid_status" | "user_not_found") {
    super(code);
  }
}

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const MAX_USER_LIMIT = 1000;

/** Splits on newlines, commas, semicolons and spaces; lowercases, dedupes, reports malformed tokens. */
export async function addAllowlist(db: Db, raw: string): Promise<{ added: string[]; invalid: string[] }> {
  const tokens = raw.split(/[\s,;]+/).map(normalizeEmail).filter(Boolean);
  const added: string[] = [];
  const invalid: string[] = [];
  for (const t of tokens) {
    const bucket = EMAIL_RE.test(t) ? added : invalid;
    if (!bucket.includes(t)) bucket.push(t);
  }
  if (added.length) await db.insert(allowlist).values(added.map((email) => ({ email }))).onConflictDoNothing();
  return { added, invalid };
}

async function signOutEverywhere(db: Db, where: ReturnType<typeof eq>): Promise<void> {
  const rows = await db.select({ id: users.id }).from(users).where(where);
  if (rows.length) {
    await db.delete(sessions).where(inArray(sessions.userId, rows.map((r) => r.id)));
  }
}

/** Removes the email and, if that person already signed in, ends their sessions. Admins are refused. */
export async function removeAllowlist(db: Db, email: string, adminEmails = ""): Promise<void> {
  const e = normalizeEmail(email);
  if (isAdmin(e, adminEmails)) throw new AdminError("admin_protected");
  await db.transaction(async (tx) => {
    await tx.delete(allowlist).where(eq(allowlist.email, e));
    await signOutEverywhere(tx as unknown as Db, eq(users.email, e));
    const rows = await tx.select({ id: users.id }).from(users).where(eq(users.email, e));
    if (rows.length) await tx.delete(savedCharts).where(inArray(savedCharts.userId, rows.map((r) => r.id)));
  });
}

/** `null` restores the global default; otherwise an integer 0..1000. */
export async function setUserLimit(db: Db, userId: string, limit: number | null): Promise<void> {
  if (limit !== null && (!Number.isInteger(limit) || limit < 0 || limit > MAX_USER_LIMIT)) {
    throw new AdminError("invalid_limit");
  }
  await db.update(users).set({ dailyLimit: limit }).where(eq(users.id, userId));
}

/** Disabling also deletes the user's Auth.js sessions so they are signed out at once. Admins are refused. */
export async function setUserStatus(
  db: Db,
  userId: string,
  status: "active" | "disabled",
  adminEmails = "",
): Promise<void> {
  if (status !== "active" && status !== "disabled") throw new AdminError("invalid_status");
  const rows = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!rows[0]) throw new AdminError("user_not_found");
  if (status === "disabled" && isAdmin(rows[0].email ?? "", adminEmails)) throw new AdminError("admin_protected");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ status }).where(eq(users.id, userId));
    if (status === "disabled") {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      await tx.delete(savedCharts).where(eq(savedCharts.userId, userId));
    }
  });
}

export type UsageRow = {
  userId: string | null;
  email: string;
  status: "active" | "disabled";
  dailyLimit: number | null;
  /** 今天（北京时间）已用次数。 */
  today: number;
  last7Days: number;
  signedIn: boolean;
};

function addDays(now: Date, n: number): Date {
  return new Date(now.getTime() + n * 86_400_000);
}

/**
 * Users plus allowlisted emails that have not signed in; `today` is today's Beijing-day usage,
 * last7Days covers the last 7 Beijing days incl. today.
 */
export async function usageSummary(db: Db, now: Date): Promise<{ users: UsageRow[]; todayGlobal: number }> {
  const today = shanghaiDay(now);
  const from = shanghaiDay(addDays(now, -6));
  const [userRows, usageRows, allowRows, globalRows] = await Promise.all([
    db
      .select({ id: users.id, email: users.email, status: users.status, dailyLimit: users.dailyLimit })
      .from(users),
    db
      .select({
        userId: dailyUsage.userId,
        total: sql<number>`sum(${dailyUsage.count})::int`,
        today: sql<number>`sum(case when ${dailyUsage.day} = ${today} then ${dailyUsage.count} else 0 end)::int`,
      })
      .from(dailyUsage)
      .where(and(gte(dailyUsage.day, from), lte(dailyUsage.day, today)))
      .groupBy(dailyUsage.userId),
    db.select({ email: allowlist.email }).from(allowlist),
    db.select({ count: globalUsage.count }).from(globalUsage).where(eq(globalUsage.day, today)),
  ]);
  const totals = new Map(usageRows.map((r) => [r.userId, { total: Number(r.total), today: Number(r.today) }]));
  const rows: UsageRow[] = userRows.map((u) => ({
    userId: u.id,
    email: normalizeEmail(u.email ?? ""),
    status: u.status,
    dailyLimit: u.dailyLimit,
    today: totals.get(u.id)?.today ?? 0,
    last7Days: totals.get(u.id)?.total ?? 0,
    signedIn: true,
  }));
  const known = new Set(rows.map((r) => r.email));
  for (const a of allowRows) {
    if (!known.has(a.email)) {
      rows.push({ userId: null, email: a.email, status: "active", dailyLimit: null, today: 0, last7Days: 0, signedIn: false });
    }
  }
  rows.sort((a, b) => a.email.localeCompare(b.email));
  return { users: rows, todayGlobal: globalRows[0]?.count ?? 0 };
}
