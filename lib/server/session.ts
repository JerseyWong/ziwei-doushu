import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { getActiveUser, isAdmin, isAllowed } from "@/lib/server/allowlist";
import { limitsFromEnv } from "@/lib/server/limits";

export type AllowedUser = { userId: string; email: string; isAdmin: boolean; dailyLimit: number | null };

/** 已登录、启用、且在白名单（或管理员）内的用户；否则 null。每次都从库里重新读。 */
export async function requireAllowedUser(): Promise<AllowedUser | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  const db = getDb();
  const { adminEmails } = limitsFromEnv();
  const user = await getActiveUser(db, userId);
  if (!user || user.status !== "active" || !user.email || !(await isAllowed(db, user.email, adminEmails))) {
    return null;
  }
  return { userId, email: user.email, isAdmin: isAdmin(user.email, adminEmails), dailyLimit: user.dailyLimit };
}
