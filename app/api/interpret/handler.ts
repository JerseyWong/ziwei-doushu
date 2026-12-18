import { z } from "zod";
import { nominalAge, normalizeMoment } from "@/lib/ziwei/flow";
import { TOPIC_LABEL } from "@/lib/ziwei/db-analysis";
import type { ZiweiChart } from "@/lib/ziwei/types";
import { readTopic } from "@/lib/dataset/read";
import { birthInfoSchema, chartFromBirthInfo } from "@/lib/server/birth";
import { badRequest, chatResponse, MAX_MESSAGE_CHARS, readJson, unauthorized, type ChatRouteDeps } from "@/lib/server/chat";
import { buildMaterial, buildSystemPrompt } from "@/lib/server/grounding/prompt";
import { extraYearsFor } from "@/lib/server/grounding/years";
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
  // 命盘上选定的农历月日时（流月/流日/流时用）；不带时只给到流年
  month: z.number().int().min(1).max(12).optional(),
  leapMonth: z.boolean().optional(),
  day: z.number().int().min(1).max(30).optional(),
  hour: z.number().int().min(0).max(11).optional(),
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

const FLOW_TIMEOUT_MS = 4000;
const gong = (p: string) => (p.endsWith("宫") ? p : `${p}宫`);

/**
 * 最终版数据集：大限场景附这一步大限，流年及更细的场景附当年（倪师小限看法）；
 * 各附命格总览，再加当前方面。读不到、超时或未配置都当作没有，不影响回答。
 */
async function flowTexts(
  deps: ChatRouteDeps, birthInfo: z.infer<typeof birthInfoSchema>, chart: ZiweiChart,
  view: YunxianView, liunianYear: number, topic: TopicKey,
): Promise<Array<{ title: string; text: string }>> {
  if (!deps.flowReading || view === "mingpan") return [];
  const kind = view === "daxian" ? "daxian" : "liunian";
  const age = nominalAge(chart, liunianYear);
  if (age < 1 || age > 100) return [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      deps.flowReading(birthInfo, { kind, age }),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), FLOW_TIMEOUT_MS); }),
    ]);
    if (!r?.found) return [];
    const x = r.reading;
    const head = x.kind === "daxian"
      ? `数据集解读·大限（第 ${x.step} 步，${x.age[0]}–${x.age[1]} 岁，大限命宫在本命${gong(x.palace)}）`
      : `数据集解读·流年（${x.year} 年，虚岁 ${x.age}，倪师小限看法：小限在本命${gong(x.palace)}）`;
    const keys: TopicKey[] = topic === "overview" ? ["overview"] : ["overview", topic];
    return keys.map((k) => ({ title: `${head}·${TOPIC_LABEL[k]}`, text: x.c[k] }));
  } catch (e) {
    console.info(JSON.stringify({ evt: "flow_reading_error", error: e instanceof Error ? e.message : "unknown" }));
    return [];
  } finally {
    clearTimeout(timer);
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
  const { month, leapMonth, day, hour } = parsed.data;
  const moment = month !== undefined && day !== undefined && hour !== undefined
    ? normalizeMoment({ year: liunianYear, month, leap: leapMonth ?? false, day, hour })
    : undefined;
  const extraYears = extraYearsFor({
    messages,
    currentYear: Number(shanghaiDay(now).slice(0, 4)),
    selectedYear: liunianYear,
    view,
    birthLunarYear: chart.lunarInfo.lunarYear,
  });
  const [texts, flows] = await Promise.all([
    datasetTexts(deps, birthInfo, topic),
    flowTexts(deps, birthInfo, chart, view, liunianYear, topic),
  ]);
  const material = buildMaterial({ chart, view, liunianYear, moment, extraYears, datasetTexts: texts, flowTexts: flows });

  return chatResponse(req, deps, user, now, {
    route: "interpret",
    system: buildSystemPrompt(),
    material,
    messages,
    chart,
  });
}
