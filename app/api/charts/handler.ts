import { z } from "zod";
import type { Db } from "@/db/client";
import {
  MAX_OTHER_CHARTS,
  SavedChartError,
  consentStatus,
  createChart,
  deleteChart,
  listCharts,
  savedBirthSchema,
  updateChart,
} from "@/lib/server/savedCharts";
import type { AllowedUser } from "@/lib/server/session";

export type ChartsDeps = {
  getUser: () => Promise<AllowedUser | null>;
  getDb: () => Db;
};

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

const createSchema = z.object({
  label: z.string().max(200),
  birth: savedBirthSchema,
  isSelf: z.boolean().optional(),
  consent: z.boolean().optional(),
});
const patchSchema = z
  .object({ label: z.string().max(200).optional(), isSelf: z.boolean().optional() })
  .refine((p) => p.label !== undefined || p.isSelf !== undefined);

const STATUS: Record<SavedChartError["code"], number> = {
  consent_required: 403,
  limit_reached: 409,
  invalid_label: 400,
  not_found: 404,
};

function failure(e: unknown): Response {
  if (e instanceof SavedChartError) return json({ error: e.code }, STATUS[e.code]);
  // 只记录错误类别，不带出生信息。
  console.error("charts route failed", e instanceof Error ? e.name : "unknown");
  return json({ error: "server_error" }, 500);
}

async function readJson(req: Request): Promise<unknown | undefined> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

export async function handleList(deps: ChartsDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  try {
    const db = deps.getDb();
    const [charts, consented] = await Promise.all([listCharts(db, user.userId), consentStatus(db, user.userId)]);
    return json({ charts, consented, maxOther: MAX_OTHER_CHARTS });
  } catch (e) {
    return failure(e);
  }
}

export async function handleCreate(req: Request, deps: ChartsDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const parsed = createSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "bad_request" }, 400);
  try {
    const chart = await createChart(deps.getDb(), user.userId, parsed.data);
    return json({ chart }, 201);
  } catch (e) {
    return failure(e);
  }
}

export async function handlePatch(req: Request, id: string, deps: ChartsDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const parsed = patchSchema.safeParse(await readJson(req));
  if (!parsed.success) return json({ error: "bad_request" }, 400);
  try {
    const chart = await updateChart(deps.getDb(), user.userId, id, parsed.data);
    return json({ chart });
  } catch (e) {
    return failure(e);
  }
}

export async function handleDelete(id: string, deps: ChartsDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  try {
    await deleteChart(deps.getDb(), user.userId, id);
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (e) {
    return failure(e);
  }
}

