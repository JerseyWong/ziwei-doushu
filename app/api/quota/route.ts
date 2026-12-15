import { getDb } from "@/db/client";
import { limitsFromEnv } from "@/lib/server/limits";
import { limitFor, remaining } from "@/lib/server/quota";
import { requireAllowedUser } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(): Promise<Response> {
  const user = await requireAllowedUser();
  if (!user) return Response.json({ loggedIn: false }, { headers: NO_STORE });
  const { defaultLimit } = limitsFromEnv();
  const limit = limitFor(user, defaultLimit);
  return Response.json(
    {
      loggedIn: true,
      remaining: await remaining(getDb(), user.userId, limit, new Date()),
      limit,
      isAdmin: user.isAdmin,
    },
    { headers: NO_STORE },
  );
}
