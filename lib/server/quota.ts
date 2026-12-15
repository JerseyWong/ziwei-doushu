import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { aiLock, dailyUsage, globalUsage } from "@/db/schema";
import { shanghaiDay } from "@/lib/server/time";

export type ReserveResult = "ok" | "user_exhausted" | "global_exhausted";

export function limitFor(user: { dailyLimit: number | null }, defaultLimit: number): number {
  return user.dailyLimit ?? defaultLimit;
}

/**
 * Billed model calls are capped separately from the charged count, because an aborted or
 * failed call is refunded to the user (spec §6.4) but still billed by the provider. Without
 * these caps, repeated near-end aborts would keep GLOBAL_DAILY_LIMIT from ever tripping.
 * Per user per Beijing day: attempts ≤ USER_ATTEMPT_FACTOR × that user's limit.
 * Globally per Beijing day: attempts ≤ GLOBAL_ATTEMPT_FACTOR × GLOBAL_DAILY_LIMIT.
 */
export const USER_ATTEMPT_FACTOR = 3;
export const GLOBAL_ATTEMPT_FACTOR = 2;

class Rollback extends Error {
  constructor(readonly reason: Exclude<ReserveResult, "ok">) {
    super(reason);
  }
}

/**
 * Atomically reserves one message and records one billed attempt. Each row is bumped by a
 * conditional upsert (`count = count + 1, attempts = attempts + 1 WHERE count < limit AND
 * attempts < cap`), so concurrent callers can never push either counter past its limit; a
 * missing RETURNING row means a limit was hit. The global row goes first, and either failure
 * rolls the whole transaction back. Hitting an attempt cap reports the same reason as hitting
 * the corresponding count limit.
 */
export async function reserve(
  db: Db,
  userId: string,
  limit: number,
  globalLimit: number,
  now: Date,
): Promise<ReserveResult> {
  // A non-positive limit must never admit anyone: the first upsert of a day would
  // otherwise INSERT count = 1 regardless of the limit.
  if (globalLimit <= 0) return "global_exhausted";
  if (limit <= 0) return "user_exhausted";
  const day = shanghaiDay(now);
  try {
    await db.transaction(async (tx) => {
      const g = await tx
        .insert(globalUsage)
        .values({ day, count: 1, attempts: 1 })
        .onConflictDoUpdate({
          target: globalUsage.day,
          set: { count: sql`${globalUsage.count} + 1`, attempts: sql`${globalUsage.attempts} + 1` },
          setWhere: sql`${globalUsage.count} < ${globalLimit} AND ${globalUsage.attempts} < ${globalLimit * GLOBAL_ATTEMPT_FACTOR}`,
        })
        .returning({ count: globalUsage.count });
      if (g.length === 0) throw new Rollback("global_exhausted");

      const u = await tx
        .insert(dailyUsage)
        .values({ userId, day, count: 1, attempts: 1 })
        .onConflictDoUpdate({
          target: [dailyUsage.userId, dailyUsage.day],
          set: { count: sql`${dailyUsage.count} + 1`, attempts: sql`${dailyUsage.attempts} + 1` },
          setWhere: sql`${dailyUsage.count} < ${limit} AND ${dailyUsage.attempts} < ${limit * USER_ATTEMPT_FACTOR}`,
        })
        .returning({ count: dailyUsage.count });
      if (u.length === 0) throw new Rollback("user_exhausted");
    });
    return "ok";
  } catch (e) {
    if (e instanceof Rollback) return e.reason;
    throw e;
  }
}

/**
 * Gives back one reservation on both counters for `now`'s Beijing day; never below 0.
 * `attempts` is deliberately left alone: the provider billed the call anyway.
 * Callers must pass the same `now` they passed to `reserve`, otherwise a refund
 * across Beijing midnight would hit the wrong day.
 */
export async function refund(db: Db, userId: string, now: Date): Promise<void> {
  const day = shanghaiDay(now);
  await db.transaction(async (tx) => {
    await tx
      .update(globalUsage)
      .set({ count: sql`GREATEST(${globalUsage.count} - 1, 0)` })
      .where(eq(globalUsage.day, day));
    await tx
      .update(dailyUsage)
      .set({ count: sql`GREATEST(${dailyUsage.count} - 1, 0)` })
      .where(and(eq(dailyUsage.userId, userId), eq(dailyUsage.day, day)));
  });
}

/** Readings `reserve` would still admit today for this user (ignoring the global limits). */
export async function remaining(db: Db, userId: string, limit: number, now: Date): Promise<number> {
  const rows = await db
    .select({ count: dailyUsage.count, attempts: dailyUsage.attempts })
    .from(dailyUsage)
    .where(and(eq(dailyUsage.userId, userId), eq(dailyUsage.day, shanghaiDay(now))));
  const count = rows[0]?.count ?? 0;
  const attempts = rows[0]?.attempts ?? 0;
  return Math.max(0, Math.min(limit - count, limit * USER_ATTEMPT_FACTOR - attempts));
}

/**
 * 进行中锁：每个用户一行，与日期无关（跨北京时间 0 点不丢）。无锁，或锁早于 `now - staleMs`
 * 时取得，原子完成。
 */
export async function acquireLock(db: Db, userId: string, now: Date, staleMs = 300_000): Promise<boolean> {
  const cutoff = new Date(now.getTime() - staleMs);
  const rows = await db
    .insert(aiLock)
    .values({ userId, lockedAt: now })
    .onConflictDoUpdate({
      target: aiLock.userId,
      set: { lockedAt: now },
      setWhere: sql`${aiLock.lockedAt} < ${cutoff.toISOString()}::timestamptz`,
    })
    .returning({ userId: aiLock.userId });
  return rows.length > 0;
}

export async function releaseLock(db: Db, userId: string): Promise<void> {
  await db.delete(aiLock).where(eq(aiLock.userId, userId));
}
