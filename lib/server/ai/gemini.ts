import { GoogleGenAI } from "@google/genai";
import { AiIncompleteError, AiSafetyBlockedError, type AiProvider, type AiStream, type AiStreamInput, type AiUsage } from "./provider";

export const DEFAULT_AI_MODEL = "gemini-3.8-flash";
export const DEFAULT_THINKING_LEVEL = "HIGH";
const THINKING_LEVELS = new Set(["MINIMAL", "LOW", "MEDIUM", "HIGH"]);

/**
 * 思考深度。Gemini 3 / 4 系列用 thinkingLevel（low / medium / high），旧的 thinkingBudget 已不推荐，
 * 两者同传会 400。规则：
 * - AI_THINKING_LEVEL 合法 → 用它（不区分大小写）；
 * - 否则 AI_THINKING_BUDGET 是整数（≥ -1）→ 按旧参数传，留给 Gemini 2.5 等只认预算的模型；
 * - 都没有 → thinkingLevel HIGH（逐月、逐年比较需要更深的推理）。
 */
function thinkingConfig(): { thinkingLevel: string } | { thinkingBudget: number } {
  const level = process.env.AI_THINKING_LEVEL?.trim().toUpperCase();
  if (level && THINKING_LEVELS.has(level)) return { thinkingLevel: level };
  const raw = process.env.AI_THINKING_BUDGET;
  if (raw !== undefined && raw.trim() !== "") {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= -1) return { thinkingBudget: n };
  }
  return { thinkingLevel: DEFAULT_THINKING_LEVEL };
}

// FinishReason values (from @google/genai types) that mean a content filter stopped generation.
const SAFETY_FINISH = new Set([
  "SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT",
]);
// Finish reasons that cut the reading short for non-safety reasons: the caller must not save
// (or charge for) a truncated reading (spec 6.4: only fully generated readings count).
const INCOMPLETE_FINISH = new Set(["MAX_TOKENS", "RECITATION", "LANGUAGE", "OTHER", "MALFORMED_FUNCTION_CALL"]);

let client: GoogleGenAI | null = null;
let clientKey: string | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  if (!client || clientKey !== apiKey) {
    client = new GoogleGenAI({ apiKey });
    clientKey = apiKey;
  }
  return client;
}

export function createGeminiProvider(): AiProvider {
  return {
    stream({ system, messages, maxOutputTokens, signal }: AiStreamInput): AiStream {
      let usage: AiUsage = { promptTokens: 0, outputTokens: 0 };
      return {
        async *[Symbol.asyncIterator]() {
          const ai = getClient();
          const response = await ai.models.generateContentStream({
            model: process.env.AI_MODEL || DEFAULT_AI_MODEL,
            contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            config: {
              systemInstruction: system,
              maxOutputTokens,
              // Thinking tokens can count against maxOutputTokens; cap them so long spreads finish.
              // eslint-disable-next-line @typescript-eslint/no-explicit-any -- SDK 的 ThinkingLevel 是枚举，值即这些大写字符串
              thinkingConfig: thinkingConfig() as any,
              abortSignal: signal,
            },
          });
          let produced = false;
          for await (const chunk of response) {
            if (chunk.promptFeedback?.blockReason) throw new AiSafetyBlockedError(`Prompt blocked: ${chunk.promptFeedback.blockReason}`);
            const u = chunk.usageMetadata;
            if (u) {
              // Thinking tokens are billed as output, so count them with the visible candidates.
              usage = {
                promptTokens: u.promptTokenCount ?? 0,
                outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
                thoughtsTokens: u.thoughtsTokenCount ?? 0,
              };
            }
            const text = chunk.text;
            if (text) {
              produced = true;
              yield { text };
            }
            const finish = chunk.candidates?.[0]?.finishReason;
            if (finish && SAFETY_FINISH.has(finish)) throw new AiSafetyBlockedError(`Response blocked: ${finish}`);
            if (finish && INCOMPLETE_FINISH.has(finish)) throw new AiIncompleteError(`Gemini stopped early: ${finish}`);
          }
          if (!produced) throw new Error("Gemini returned an empty response");
        },
        usage: () => ({ ...usage }),
      };
    },
  };
}
