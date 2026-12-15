import { z } from "zod";
import type { DatasetQuery } from "@/lib/dataset/read";
import { readTopic } from "@/lib/dataset/read";
import type { AllowedUser } from "@/lib/server/session";
import type { BirthInfo } from "@/lib/ziwei/types";
import type { TopicKey } from "@/lib/ziwei/db-analysis";

const TOPICS = [
  "overview", "personality", "love", "career", "wealth", "health", "family",
  "children", "move", "friends", "home", "spirit", "parents",
] as const satisfies readonly TopicKey[];

const bodySchema = z.object({
  birthInfo: z.object({
    year: z.number().int(),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    hour: z.number().int().min(0).max(11),
    gender: z.enum(["male", "female"]),
    leapMonthPolicy: z.enum(["split", "next-month", "prev-month", "origin-month"]).optional(),
  }),
  topic: z.enum(TOPICS),
});

export type AnalysisDeps = {
  getUser: () => Promise<AllowedUser | null>;
  getQuery: () => DatasetQuery;
};

export async function handleAnalysis(req: Request, deps: AnalysisDeps): Promise<Response> {
  if (!(await deps.getUser())) return Response.json({ error: "unauthorized" }, { status: 401 });
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const { birthInfo, topic } = parsed.data;
  const r = await readTopic(deps.getQuery(), birthInfo as BirthInfo, topic);
  const headers = { "Cache-Control": "private, max-age=86400" };
  if (r.found) return Response.json({ found: true, topic, text: r.text }, { headers });
  return Response.json({ found: false, reason: r.reason }, { headers });
}
