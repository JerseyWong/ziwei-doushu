import { getDb } from "@/db/client";
import { requireAllowedUser } from "@/lib/server/session";
import { handleCreate, handleList } from "./handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deps = { getUser: requireAllowedUser, getDb };

export async function GET(): Promise<Response> {
  return handleList(deps);
}

export async function POST(req: Request): Promise<Response> {
  return handleCreate(req, deps);
}
