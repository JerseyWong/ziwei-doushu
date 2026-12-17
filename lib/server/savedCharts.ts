import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { savedCharts, users } from "@/db/schema";
import { birthInfoSchema } from "@/lib/server/birth";

export const MAX_OTHER_CHARTS = 9;
export const LABEL_MAX = 10;

export type SavedChartErrorCode =
  | "consent_required"
  | "invalid_label"
  | "limit_reached"
  | "not_found";

export class SavedChartError extends Error {
  constructor(readonly code: SavedChartErrorCode) {
    super(code);
  }
}

const origInputSchema = z.object({
  year: z.number().int().min(1900).max(2100),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  clockHour: z.number().int().min(0).max(23),
  clockMinute: z.number().int().min(0).max(59),
});

/**
 * 保存用的出生信息：排盘所需字段 + 原始钟点 + 出生省市。
 * zod 默认丢弃未知字段，因此姓名、经度等不会入库。
 */
export const savedBirthSchema = z
  .object({
    ...birthInfoSchema.shape,
    origInput: origInputSchema.optional(),
    province: z.string().max(20).optional(),
    city: z.string().max(20).optional(),
  })
  .refine(
    (b) => {
      const d = new Date(Date.UTC(b.year, b.month - 1, b.day));
      return d.getUTCFullYear() === b.year && d.getUTCMonth() === b.month - 1 && d.getUTCDate() === b.day;
    },
    { message: "日期不存在" },
  );

export type SavedBirth = z.infer<typeof savedBirthSchema>;

export type SavedChartView = { id: string; label: string; isSelf: boolean; birth: SavedBirth };

type Tx = Db;

function normalizeLabel(raw: string): string {
  const label = String(raw ?? "").trim();
  const len = Array.from(label).length;
  if (len < 1 || len > LABEL_MAX) throw new SavedChartError("invalid_label");
  return label;
}

const toView = (r: typeof savedCharts.$inferSelect): SavedChartView => ({
  id: r.id,
  label: r.label,
  isSelf: r.isSelf,
  birth: r.birth as SavedBirth,
});

/** 锁住该用户的行，使同一用户的保存操作串行，避免并发突破上限。 */
async function lockUser(tx: Tx, userId: string): Promise<{ consentAt: Date | null }> {
  const rows = await tx
    .select({ consentAt: users.chartSaveConsentAt })
    .from(users)
    .where(eq(users.id, userId))
    .for("update");
  if (!rows[0]) throw new SavedChartError("not_found");
  return rows[0];
}

async function countOthers(tx: Tx, userId: string): Promise<number> {
  const r = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(savedCharts)
    .where(and(eq(savedCharts.userId, userId), eq(savedCharts.isSelf, false)));
  return Number(r[0]?.n ?? 0);
}

export async function listCharts(db: Db, userId: string): Promise<SavedChartView[]> {
  const rows = await db
    .select()
    .from(savedCharts)
    .where(eq(savedCharts.userId, userId))
    .orderBy(desc(savedCharts.isSelf), asc(savedCharts.createdAt), asc(savedCharts.id));
  return rows.map(toView);
}

export async function consentStatus(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .select({ at: users.chartSaveConsentAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return rows[0]?.at != null;
}

export async function createChart(
  db: Db,
  userId: string,
  input: { label: string; birth: SavedBirth; isSelf?: boolean; consent?: boolean },
): Promise<SavedChartView> {
  const label = normalizeLabel(input.label);
  const isSelf = input.isSelf === true;
  return db.transaction(async (t) => {
    const tx = t as unknown as Tx;
    const { consentAt } = await lockUser(tx, userId);
    if (!consentAt) {
      if (input.consent !== true) throw new SavedChartError("consent_required");
      await tx.update(users).set({ chartSaveConsentAt: new Date() }).where(eq(users.id, userId));
    }
    if (isSelf) {
      const existing = await tx
        .select()
        .from(savedCharts)
        .where(and(eq(savedCharts.userId, userId), eq(savedCharts.isSelf, true)))
        .limit(1);
      if (existing[0]) {
        const [row] = await tx
          .update(savedCharts)
          .set({ label, birth: input.birth, updatedAt: new Date() })
          .where(eq(savedCharts.id, existing[0].id))
          .returning();
        return toView(row);
      }
    } else if ((await countOthers(tx, userId)) >= MAX_OTHER_CHARTS) {
      throw new SavedChartError("limit_reached");
    }
    const [row] = await tx
      .insert(savedCharts)
      .values({ userId, label, isSelf, birth: input.birth })
      .returning();
    return toView(row);
  });
}

export async function updateChart(
  db: Db,
  userId: string,
  id: string,
  patch: { label?: string; isSelf?: boolean },
): Promise<SavedChartView> {
  const label = patch.label === undefined ? undefined : normalizeLabel(patch.label);
  return db.transaction(async (t) => {
    const tx = t as unknown as Tx;
    await lockUser(tx, userId);
    const found = await tx
      .select()
      .from(savedCharts)
      .where(and(eq(savedCharts.id, id), eq(savedCharts.userId, userId)))
      .limit(1);
    const cur = found[0];
    if (!cur) throw new SavedChartError("not_found");
    const set: Partial<typeof savedCharts.$inferInsert> = { updatedAt: new Date() };
    if (label !== undefined) set.label = label;
    if (patch.isSelf !== undefined && patch.isSelf !== cur.isSelf) {
      if (patch.isSelf) {
        const oldSelf = await tx
          .select({ id: savedCharts.id })
          .from(savedCharts)
          .where(and(eq(savedCharts.userId, userId), eq(savedCharts.isSelf, true)))
          .limit(1);
        // 目标原本是常用盘：离开常用；原本命盘则变成常用。
        const others = (await countOthers(tx, userId)) - 1 + (oldSelf[0] ? 1 : 0);
        if (others > MAX_OTHER_CHARTS) throw new SavedChartError("limit_reached");
        if (oldSelf[0]) {
          await tx.update(savedCharts).set({ isSelf: false, updatedAt: new Date() }).where(eq(savedCharts.id, oldSelf[0].id));
        }
      } else if ((await countOthers(tx, userId)) + 1 > MAX_OTHER_CHARTS) {
        throw new SavedChartError("limit_reached");
      }
      set.isSelf = patch.isSelf;
    }
    const [row] = await tx.update(savedCharts).set(set).where(eq(savedCharts.id, id)).returning();
    return toView(row);
  });
}

export async function deleteChart(db: Db, userId: string, id: string): Promise<void> {
  await db.transaction(async (t) => {
    const tx = t as unknown as Tx;
    const res = await tx
      .delete(savedCharts)
      .where(and(eq(savedCharts.id, id), eq(savedCharts.userId, userId)))
      .returning({ id: savedCharts.id });
    if (!res[0]) throw new SavedChartError("not_found");
  });
}
