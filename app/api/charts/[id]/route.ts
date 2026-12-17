import { getDb } from "@/db/client";
import { requireAllowedUser } from "@/lib/server/session";
import { handleDelete, handlePatch } from "../handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deps = { getUser: requireAllowedUser, getDb };

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx): Promise<Response> {
  return handlePatch(req, (await params).id, deps);
}

export async function DELETE(_req: Request, { params }: Ctx): Promise<Response> {
  return handleDelete((await params).id, deps);
}
