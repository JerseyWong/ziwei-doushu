import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db/client";
import { purgeOldLoginAttempts } from "@/lib/server/loginRequest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Constant-time comparison of the Authorization header against `Bearer ${CRON_SECRET}`. */
function authorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Vercel Cron 每天调用一次：只删除超过 1 天的登录尝试记录（邮箱 + IP）。 */
export async function GET(req: Request): Promise<Response> {
  if (!authorized(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const loginAttemptsDeleted = await purgeOldLoginAttempts(getDb(), new Date());
  return Response.json({ loginAttemptsDeleted }, { headers: { "Cache-Control": "no-store" } });
}
