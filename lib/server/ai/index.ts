import { createFakeProvider, type FakeOptions } from "./fake";
import { createGeminiProvider } from "./gemini";
import type { AiProvider } from "./provider";

export * from "./provider";

export const DEFAULT_AI_MAX_OUTPUT_TOKENS = 8192;

/** AI_MAX_OUTPUT_TOKENS as a positive integer, default 8192. */
export function aiMaxOutputTokens(): number {
  const n = Number(process.env.AI_MAX_OUTPUT_TOKENS);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_AI_MAX_OUTPUT_TOKENS;
}

/** Chosen per call from AI_PROVIDER (`gemini` | `fake`, default `gemini`). */
export function getProvider(fake?: FakeOptions): AiProvider {
  return process.env.AI_PROVIDER === "fake" ? createFakeProvider(fake) : createGeminiProvider();
}
