import { z } from "zod";
import { readTopic } from "@/lib/dataset/read";
import { birthInfoSchema, chartFromBirthInfo } from "@/lib/server/birth";
import { badRequest, chatResponse, MAX_MESSAGE_CHARS, readJson, unauthorized, type ChatRouteDeps } from "@/lib/server/chat";
import { buildMaterial, buildSystemPrompt } from "@/lib/server/grounding/prompt";
import { shanghaiDay } from "@/lib/server/time";
import type { TopicKey } from "@/lib/ziwei/db-analysis";
import type { YunxianView } from "@/lib/ziwei/yunxian-context";

const TOPICS = [
  "overview", "personality", "love", "career", "wealth", "health", "family",
  "children", "move", "friends", "home", "spirit", "parents",
] as const satisfies readonly TopicKey[];

const VIEWS = [
  "mingpan", "daxian", "liunian", "xiaoxian", "liuyue", "liuri", "liushi",
] as const satisfies readonly YunxianView[];

/** 用户消息超长报 400；模型回答可能超过上限，超长时截到前 MAX_MESSAGE_CHARS 字继续。 */
const messageSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: z.string().min(1).max(MAX_MESSAGE_CHARS) }),
  z.object({
    role: z.literal("assistant"),
    content: z
      .string()
      .min(1)
      .transform((s) => (s.length > MAX_MESSAGE_CHARS ? s.slice(0, MAX_MESSAGE_CHARS) : s)),
  }),
]);

const bodySchema = z.object({
  birthInfo: birthInfoSchema,
  messages: z
    .array(messageSchema)
    .min(1)
    .refine((ms) => ms[ms.length - 1]?.role === "user", { message: "最后一条必须是 user" }),
  view: z.enum(VIEWS).optional(),
  liunianYear: z.number().int().min(1900).max(2100).optional(),
  topic: z.enum(TOPICS).optional(),
});

type DatasetTexts = Parameters<typeof buildMaterial>[0]["datasetTexts"];

/** 读命格总览与当前方面；数据集库出错时当作没有数据集文字（材料改用原话检索）。 */
async function datasetTexts(deps: ChatRouteDeps, birthInfo: z.infer<typeof birthInfoSchema>, topic: TopicKey): Promise<DatasetTexts> {
  try {
    const q = deps.getQuery();
    const overview = await readTopic(q, birthInfo, "overview");
    if (!overview.found) return {};
    if (topic === "overview") return { overview: overview.text };
    const t = await readTopic(q, birthInfo, topic);
    return t.found ? { overview: overview.text, topic: { key: topic, text: t.text } } : { overview: overview.text };
  } catch (e) {
    console.info(JSON.stringify({ evt: "dataset_error", error: e instanceof Error ? e.name : "unknown" }));
    return {};
  }
}

export async function handleInterpret(req: Request, deps: ChatRouteDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return unauthorized();
  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  const { birthInfo, messages, view = "mingpan", topic = "overview" } = parsed.data;

  const now = deps.now?.() ?? new Date();
  const liunianYear = parsed.data.liunianYear ?? Number(shanghaiDay(now).slice(0, 4));
  const chart = chartFromBirthInfo(birthInfo);
  const material = buildMaterial({ chart, view, liunianYear, datasetTexts: await datasetTexts(deps, birthInfo, topic) });

  return chatResponse(req, deps, user, now, {
    route: "interpret",
    system: buildSystemPrompt(),
    material,
    messages,
    chart,
  });
}
