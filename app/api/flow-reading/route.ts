import { finalEditionConfigured, r2Fetcher } from "@/lib/dataset/finalEdition";
import { requireAllowedUser } from "@/lib/server/session";
import { handleFlowReading } from "./handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  return handleFlowReading(req, { getUser: requireAllowedUser, configured: finalEditionConfigured, fetcher: r2Fetcher });
}
