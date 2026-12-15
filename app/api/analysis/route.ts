import { getDatasetQuery } from "@/lib/dataset/read";
import { requireAllowedUser } from "@/lib/server/session";
import { handleAnalysis } from "./handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  return handleAnalysis(req, { getUser: requireAllowedUser, getQuery: getDatasetQuery });
}
