import { afterEach, beforeEach, expect, test, vi } from "vitest";

const generateContentStream = vi.fn();
const ctor = vi.fn();
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContentStream };
    constructor(opts: unknown) {
      ctor(opts);
    }
  },
}));

import { AiIncompleteError, AiSafetyBlockedError, aiMaxOutputTokens, getProvider } from "@/lib/server/ai";
import { createFakeProvider } from "@/lib/server/ai/fake";
import { createGeminiProvider } from "@/lib/server/ai/gemini";

const input = (signal = new AbortController().signal) => ({ system: "sys", messages: [{ role: "user" as const, content: "usr" }], maxOutputTokens: 123, signal });

async function collect(it: AsyncIterable<{ text: string }>): Promise<string> {
  let s = "";
  for await (const c of it) s += c.text;
  return s;
}

beforeEach(() => {
  generateContentStream.mockReset();
  ctor.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

// ---------- fake ----------

test("fake provider streams a reading in the target format in several chunks", async () => {
  const s = createFakeProvider().stream(input());
  const chunks: string[] = [];
  for await (const c of s) chunks.push(c.text);
  expect(chunks.length).toBeGreaterThan(3);
  const text = chunks.join("");
  expect(text.match(/^\*\*【.+】\*\*$/gm)!.length).toBeGreaterThan(2);
  expect(text).not.toMatch(/^#/m);
  const u = s.usage();
  expect(u.promptTokens).toBeGreaterThan(0);
  expect(u.outputTokens).toBeGreaterThan(0);
});

test("fake provider throws after FAKE_AI_FAIL_AFTER chunks", async () => {
  vi.stubEnv("FAKE_AI_FAIL_AFTER", "2");
  const got: string[] = [];
  await expect(async () => {
    for await (const c of createFakeProvider().stream(input())) got.push(c.text);
  }).rejects.toThrow();
  expect(got).toHaveLength(2);
});

test("fake provider stops with AbortError when aborted", async () => {
  vi.stubEnv("FAKE_AI_DELAY_MS", "5");
  const ac = new AbortController();
  const got: string[] = [];
  await expect(async () => {
    for await (const c of createFakeProvider().stream(input(ac.signal))) {
      got.push(c.text);
      ac.abort();
    }
  }).rejects.toMatchObject({ name: "AbortError" });
  expect(got).toHaveLength(1);
});

test("getProvider picks by AI_PROVIDER", async () => {
  vi.stubEnv("AI_PROVIDER", "fake");
  expect(await collect(getProvider().stream(input()))).toMatch(/^\*\*【整体格局】\*\*$/m);
  vi.stubEnv("AI_PROVIDER", "gemini");
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue((async function* () { yield { text: "g" }; })());
  expect(await collect(getProvider().stream(input()))).toBe("g");
});

// ---------- gemini (SDK mocked; no network) ----------

test("gemini provider passes config and reads usage from the last chunk", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("AI_MODEL", "some-model");
  generateContentStream.mockResolvedValue(
    (async function* () {
      yield { text: "Hello " };
      yield { text: undefined };
      yield { text: "world", usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 } };
    })(),
  );
  const signal = new AbortController().signal;
  const s = createGeminiProvider().stream(input(signal));
  expect(await collect(s)).toBe("Hello world");
  expect(s.usage()).toEqual({ promptTokens: 10, outputTokens: 7, thoughtsTokens: 2 });
  expect(ctor).toHaveBeenCalledWith({ apiKey: "test-key" });
  expect(generateContentStream).toHaveBeenCalledWith({
    model: "some-model",
    contents: [{ role: "user", parts: [{ text: "usr" }] }],
    config: { systemInstruction: "sys", maxOutputTokens: 123, thinkingConfig: { thinkingLevel: "HIGH" }, abortSignal: signal },
  });
});

test("gemini provider defaults the model and returns zero usage when unknown", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  vi.stubEnv("AI_MODEL", "");
  generateContentStream.mockResolvedValue((async function* () { yield { text: "x" }; })());
  const s = createGeminiProvider().stream(input());
  expect(s.usage()).toEqual({ promptTokens: 0, outputTokens: 0 });
  await collect(s);
  expect(s.usage()).toEqual({ promptTokens: 0, outputTokens: 0 });
  expect(generateContentStream.mock.calls[0][0].model).toBe("gemini-3.8-flash");
});

test("gemini provider throws AiSafetyBlockedError on prompt block", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue(
    (async function* () { yield { promptFeedback: { blockReason: "SAFETY" } }; })(),
  );
  await expect(collect(createGeminiProvider().stream(input()))).rejects.toBeInstanceOf(AiSafetyBlockedError);
});

test("gemini provider throws AiSafetyBlockedError on safety finish reason after partial text", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue(
    (async function* () {
      yield { text: "part", candidates: [{ finishReason: "STOP_NOT_YET" }] };
      yield { candidates: [{ finishReason: "PROHIBITED_CONTENT" }] };
    })(),
  );
  const got: string[] = [];
  await expect(async () => {
    for await (const c of createGeminiProvider().stream(input())) got.push(c.text);
  }).rejects.toBeInstanceOf(AiSafetyBlockedError);
  expect(got).toEqual(["part"]);
});

test("gemini provider throws AiIncompleteError on MAX_TOKENS after yielding the text received", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue(
    (async function* () {
      yield { text: "a" };
      yield { text: "b", candidates: [{ finishReason: "MAX_TOKENS" }] };
    })(),
  );
  const got: string[] = [];
  const err = await (async () => {
    for await (const c of createGeminiProvider().stream(input())) got.push(c.text);
  })().catch((e) => e);
  expect(err).toBeInstanceOf(AiIncompleteError);
  expect(err).not.toBeInstanceOf(AiSafetyBlockedError);
  expect(got).toEqual(["a", "b"]);
});

test("gemini provider completes normally on STOP", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue(
    (async function* () { yield { text: "ok", candidates: [{ finishReason: "STOP" }] }; })(),
  );
  expect(await collect(createGeminiProvider().stream(input()))).toBe("ok");
});

test("gemini provider：思考等级优先，其次旧的思考预算，都没有则 HIGH；两者从不同传", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  const cases: [string | undefined, string | undefined, object][] = [
    [undefined, undefined, { thinkingLevel: "HIGH" }],
    ["medium", undefined, { thinkingLevel: "MEDIUM" }],
    [" Low ", "512", { thinkingLevel: "LOW" }],
    ["junk", "256", { thinkingBudget: 256 }],
    [undefined, "0", { thinkingBudget: 0 }],
    ["", "junk", { thinkingLevel: "HIGH" }],
  ];
  for (const [level, budget, expected] of cases) {
    vi.stubEnv("AI_THINKING_LEVEL", level as string);
    vi.stubEnv("AI_THINKING_BUDGET", budget as string);
    generateContentStream.mockResolvedValue((async function* () { yield { text: "x" }; })());
    await collect(createGeminiProvider().stream(input()));
    expect(generateContentStream.mock.lastCall![0].config.thinkingConfig, JSON.stringify([level, budget])).toEqual(expected);
  }
});

test("aiMaxOutputTokens defaults to 8192", () => {
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "");
  expect(aiMaxOutputTokens()).toBe(8192);
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "2048");
  expect(aiMaxOutputTokens()).toBe(2048);
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "-5");
  expect(aiMaxOutputTokens()).toBe(8192);
});

test("gemini provider throws a clear error without GEMINI_API_KEY, only when streamed", async () => {
  vi.stubEnv("GEMINI_API_KEY", "");
  const s = createGeminiProvider().stream(input());
  await expect(collect(s)).rejects.toThrow(/GEMINI_API_KEY/);
  expect(generateContentStream).not.toHaveBeenCalled();
});

test("gemini provider fails (not safety) on early non-safety stops and empty responses", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue(
    (async function* () { yield { text: "a", candidates: [{ finishReason: "RECITATION" }] }; })(),
  );
  const err = await collect(createGeminiProvider().stream(input())).catch((e) => e);
  expect(err).toBeInstanceOf(AiIncompleteError);
  expect(err).not.toBeInstanceOf(AiSafetyBlockedError);
  generateContentStream.mockResolvedValue((async function* () { yield { candidates: [{ finishReason: "STOP" }] }; })());
  await expect(collect(createGeminiProvider().stream(input()))).rejects.toThrow(/empty/);
});

test("aiMaxOutputTokens is 8192 when the env var is unset", () => {
  vi.stubEnv("AI_MAX_OUTPUT_TOKENS", undefined as unknown as string);
  delete process.env.AI_MAX_OUTPUT_TOKENS;
  expect(aiMaxOutputTokens()).toBe(8192);
});

test("gemini provider maps multi-turn messages to contents, assistant -> model", async () => {
  vi.stubEnv("GEMINI_API_KEY", "k");
  generateContentStream.mockResolvedValue((async function* () { yield { text: "x" }; })());
  await collect(
    createGeminiProvider().stream({
      system: "sys",
      messages: [
        { role: "user", content: "q1" },
        { role: "assistant", content: "a1" },
        { role: "user", content: "q2" },
      ],
      maxOutputTokens: 10,
      signal: new AbortController().signal,
    }),
  );
  expect(generateContentStream.mock.lastCall![0].contents).toEqual([
    { role: "user", parts: [{ text: "q1" }] },
    { role: "model", parts: [{ text: "a1" }] },
    { role: "user", parts: [{ text: "q2" }] },
  ]);
});
