import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { getActiveUser, isAdmin, isAllowed } from "@/lib/server/allowlist";
import { limitsFromEnv } from "@/lib/server/limits";
import { limitFor, remaining } from "@/lib/server/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  const loggedOut = () => Response.json({ loggedIn: false }, { headers: NO_STORE });
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return loggedOut();
  const db = getDb();
  const { defaultLimit, adminEmails } = limitsFromEnv();
  const user = await getActiveUser(db, userId);
  if (!user || user.status !== "active" || !user.email || !(await isAllowed(db, user.email, adminEmails))) {
    return loggedOut();
  }
  const limit = limitFor(user, defaultLimit);
  return Response.json(
    {
      loggedIn: true,
      remaining: await remaining(db, userId, limit, new Date()),
      limit,
      isAdmin: isAdmin(user.email, adminEmails),
    },
    { headers: NO_STORE },
  );
}
