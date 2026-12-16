import { abortError, type AiProvider, type AiStream, type AiStreamInput, type AiUsage } from "./provider";

// Deterministic stand-in for e2e/dev. Env knobs (read per stream):
//   FAKE_AI_FAIL_AFTER=N  throw after emitting N chunks
//   FAKE_AI_DELAY_MS=ms   wait between chunks (default 0) so tests can abort mid-stream
const FAKE_USAGE: AiUsage = { promptTokens: 1200, outputTokens: 800 };

const CHUNKS = [
  "**【整体格局】**\n命宫坐守的星曜决定了你的基调，这张盘整体偏稳，重在积累。\n\n",
  "**【性格与天赋】**\n你做事有分寸，遇到变动时会先观察再行动。\n\n",
  "**【事业】**\n事业宫有助力，适合稳步推进，不宜急于求成。\n\n",
  "**【感情】**\n感情上宜多沟通，少猜测，彼此留出空间。\n\n",
  "**【小结】**\n命盘显示的是倾向，不是定数；具体选择仍在你自己手里。\n",
];

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError());
    const t = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function intEnv(name: string): number | null {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export interface FakeOptions {
  failAfter?: number;
  delayMs?: number;
}

const MAX_TEST_DELAY_MS = 10_000;

function intHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null || !/^\d{1,9}$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

/**
 * Test-only per-request knobs (`x-fake-ai-fail-after`, `x-fake-ai-delay-ms`) so e2e tests can
 * exercise failures and slow streams against one server. Returns undefined — headers ignored —
 * unless AI_PROVIDER is exactly "fake", so they can never affect a real provider.
 */
export function fakeOptionsFromHeaders(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): FakeOptions | undefined {
  if (env.AI_PROVIDER !== "fake") return undefined;
  const out: FakeOptions = {};
  const failAfter = intHeader(headers, "x-fake-ai-fail-after");
  const delayMs = intHeader(headers, "x-fake-ai-delay-ms");
  if (failAfter !== null) out.failAfter = failAfter;
  if (delayMs !== null) out.delayMs = Math.min(delayMs, MAX_TEST_DELAY_MS);
  return out;
}

export function createFakeProvider(opts: FakeOptions = {}): AiProvider {
  return {
    stream({ signal }: AiStreamInput): AiStream {
      const chunks = CHUNKS;
      const failAfter = opts.failAfter ?? intEnv("FAKE_AI_FAIL_AFTER");
      const delay = opts.delayMs ?? intEnv("FAKE_AI_DELAY_MS") ?? 0;
      return {
        async *[Symbol.asyncIterator]() {
          for (let i = 0; i < chunks.length; i++) {
            if (failAfter !== null && i >= failAfter) throw new Error(`Fake AI failure after ${failAfter} chunks`);
            if (i > 0 && delay > 0) await sleep(delay, signal);
            if (signal.aborted) throw abortError();
            yield { text: chunks[i] };
          }
        },
        usage: () => ({ ...FAKE_USAGE }),
      };
    },
  };
}
