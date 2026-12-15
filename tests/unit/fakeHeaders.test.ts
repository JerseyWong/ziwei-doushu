import { expect, test } from "vitest";
import { createFakeProvider, fakeOptionsFromHeaders } from "@/lib/server/ai/fake";

const h = (o: Record<string, string>) => new Headers(o);

test("test-only fake AI headers are ignored unless AI_PROVIDER=fake", () => {
  const headers = h({ "x-fake-ai-fail-after": "2", "x-fake-ai-delay-ms": "5" });
  expect(fakeOptionsFromHeaders(headers, { AI_PROVIDER: "gemini" })).toBeUndefined();
  expect(fakeOptionsFromHeaders(headers, {})).toBeUndefined();
  expect(fakeOptionsFromHeaders(headers, { AI_PROVIDER: "fake" })).toEqual({ failAfter: 2, delayMs: 5 });
});

test("malformed header values are dropped", () => {
  expect(fakeOptionsFromHeaders(h({ "x-fake-ai-fail-after": "-1", "x-fake-ai-delay-ms": "abc" }), { AI_PROVIDER: "fake" })).toEqual({});
  expect(fakeOptionsFromHeaders(h({ "x-fake-ai-delay-ms": "999999" }), { AI_PROVIDER: "fake" })).toEqual({ delayMs: 10_000 });
});

test("options override env knobs", async () => {
  const p = createFakeProvider({ failAfter: 1, delayMs: 0 });
  const out: string[] = [];
  await expect(async () => {
    for await (const c of p.stream({ system: "s", messages: [{ role: "user", content: "u" }], signal: new AbortController().signal, maxOutputTokens: 10 }))
      out.push(c.text);
  }).rejects.toThrow(/after 1/);
  expect(out).toHaveLength(1);
});
