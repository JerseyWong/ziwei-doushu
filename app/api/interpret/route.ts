import { getDb } from "@/db/client";
import { getDatasetQuery } from "@/lib/dataset/read";
import { finalEditionConfigured, readFlowReading } from "@/lib/dataset/finalEdition";
import { aiMaxOutputTokens, getProvider } from "@/lib/server/ai";
import { fakeOptionsFromHeaders } from "@/lib/server/ai/fake";
import { limitsFromEnv } from "@/lib/server/limits";
import { requireAllowedUser } from "@/lib/server/session";
import { handleInterpret } from "./handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 秒。runChat 在 285 秒时中止模型调用，保证退还与解锁在此上限内完成。
export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  return handleInterpret(req, {
    getUser: requireAllowedUser,
    getDb,
    getQuery: getDatasetQuery,
    getProvider: (r) => getProvider(fakeOptionsFromHeaders(r.headers)),
    limits: () => limitsFromEnv(),
    maxOutputTokens: aiMaxOutputTokens,
    flowReading: finalEditionConfigured() ? (b, r) => readFlowReading(b, r) : undefined,
  });
}
