import { z } from "zod";
import { birthInfoSchema } from "@/lib/server/birth";
import type { AllowedUser } from "@/lib/server/session";
import { FE_MAX_AGE, readFlowReading, type ObjectFetcher } from "@/lib/dataset/finalEdition";

const bodySchema = z.object({
  birthInfo: birthInfoSchema,
  kind: z.enum(["daxian", "liunian"]),
  age: z.number().int().min(1).max(FE_MAX_AGE),
});

export type FlowReadingDeps = {
  getUser: () => Promise<AllowedUser | null>;
  configured: () => boolean;
  fetcher: ObjectFetcher;
};

/** 大限 / 流年解读（最终版数据集，R2）。只给登录用户，不计次数。 */
export async function handleFlowReading(req: Request, deps: FlowReadingDeps): Promise<Response> {
  if (!(await deps.getUser())) return Response.json({ error: "unauthorized" }, { status: 401 });
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  if (!deps.configured()) return Response.json({ found: false, reason: "not_configured" });
  const { birthInfo, kind, age } = parsed.data;
  try {
    const r = await readFlowReading(birthInfo, { kind, age }, deps.fetcher);
    const headers = { "Cache-Control": "private, max-age=86400" };
    return Response.json(r, { headers });
  } catch (e) {
    console.error("flow-reading failed", (e as Error).message);
    return Response.json({ error: "upstream" }, { status: 502 });
  }
}
