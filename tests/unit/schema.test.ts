import { sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { createTestDb } from "@/db/testing";

test("createTestDb 建出全部表", async () => {
  const db = await createTestDb();
  const r = await db.execute(sql`select table_name from information_schema.tables where table_schema='public'`);
  const names = (r as unknown as { rows: { table_name: string }[] }).rows.map((x) => x.table_name).sort();
  expect(names).toEqual(['account','ai_lock','allowlist','daily_usage','global_usage','login_attempts','saved_chart','session','user','verificationToken'].sort());
});
