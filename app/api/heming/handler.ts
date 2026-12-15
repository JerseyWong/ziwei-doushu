import { z } from "zod";
import { birthInfoSchema, chartFromBirthInfo } from "@/lib/server/birth";
import { badRequest, chatResponse, readJson, unauthorized, type ChatRouteDeps } from "@/lib/server/chat";
import { buildHemingMaterial, buildSystemPrompt } from "@/lib/server/grounding/prompt";

export const MAX_QUESTION_CHARS = 500;
const DEFAULT_QUESTION = "请分析两人的合盘";

const bodySchema = z.object({
  birthInfoA: birthInfoSchema,
  birthInfoB: birthInfoSchema,
  question: z.string().max(MAX_QUESTION_CHARS).optional(),
});

/** 单盘提示词按一张盘写；合盘在末尾补一句说明。 */
const HEMING_NOTE =
  "补充：本次是合盘，材料里有甲方、乙方两张命盘。说到某颗星在某宫时，要写明是哪一方的盘，并分别与该方的盘面事实一致；结合夫妻宫断语与合盘方法论分析两人关系。";

export async function handleHeming(req: Request, deps: ChatRouteDeps): Promise<Response> {
  const user = await deps.getUser();
  if (!user) return unauthorized();
  const parsed = bodySchema.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  const { birthInfoA, birthInfoB } = parsed.data;
  const question = parsed.data.question?.trim() || DEFAULT_QUESTION;

  const now = deps.now?.() ?? new Date();
  const material = buildHemingMaterial(chartFromBirthInfo(birthInfoA), chartFromBirthInfo(birthInfoB));

  return chatResponse(req, deps, user, now, {
    route: "heming",
    system: `${buildSystemPrompt()}\n\n${HEMING_NOTE}`,
    material,
    messages: [{ role: "user", content: question }],
    // 星曜核对只能对一张盘；合盘的回答同时讲两张盘，不核对。
    chart: null,
  });
}
