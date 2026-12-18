import type { Db } from "@/db/client";
import type { DatasetQuery } from "@/lib/dataset/read";
import { AiIncompleteError, AiSafetyBlockedError, type AiProvider, type AiUsage } from "@/lib/server/ai";
import { checkStars, starFootnote, type StarMismatch } from "@/lib/server/grounding/starCheck";
import type { Limits } from "@/lib/server/limits";
import { acquireLock, limitFor, refund, releaseLock, reserve } from "@/lib/server/quota";
import { crisisMessage, selfHarmPrecheck } from "@/lib/server/safety";
import type { AllowedUser } from "@/lib/server/session";
import type { BirthInfo, ZiweiChart } from "@/lib/ziwei/types";
import type { LunarMonthPolicy } from "@/lib/ziwei/algorithm";
import type { FlowReadingRequest, FlowReadingResult } from "@/lib/dataset/finalEdition";

export type Msg = { role: "user" | "assistant"; content: string };

/** 只带最近这么多条对话（材料那一条另算）。 */
export const MAX_MESSAGES = 10;
export const MAX_MESSAGE_CHARS = 4000;

/** 路由 `maxDuration` 为 300 秒；模型调用提前 15 秒中止，保证退还与解锁在函数寿命内完成。 */
export const CHAT_TIMEOUT_MS = 285_000;

export type ChatDeps = {
  provider: AiProvider;
  /** 整个请求共用一个时刻：加锁、预扣、退还都用它（跨北京时间 0 点也退到同一天）。 */
  now: Date;
  defaultLimit: number;
  globalLimit: number;
  maxOutputTokens: number;
  /** 缺省 CHAT_TIMEOUT_MS。 */
  timeoutMs?: number;
};

export type ChatInput = {
  /** 只用于日志。 */
  route: "interpret" | "heming";
  userId: string;
  dailyLimit: number | null;
  system: string;
  material: string;
  messages: Msg[];
  /** 事后星曜核对用的盘；合盘传 null（两张盘无法按一张核对），不做核对。 */
  chart: ZiweiChart | null;
  signal: AbortSignal;
};

export type ChatResult =
  | { kind: "user_exhausted" | "global_exhausted" | "in_progress" }
  | { kind: "stream"; body: ReadableStream<Uint8Array> };

const enc = new TextEncoder();
const delta = (text: string) => `data: ${JSON.stringify({ delta: { text } })}\n\n`;
const DONE = "data: [DONE]\n\n";
const INTERRUPTED = `data: ${JSON.stringify({ error: "interrupted" })}\n\n`;

function sseOnce(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(delta(text) + DONE));
      c.close();
    },
  });
}

/**
 * 失败时只记错误类别、错误名和上游 HTTP 状态码。不记错误消息：上游报错可能回显提示词片段，
 * 无法可靠脱敏。
 */
function errorFields(e: unknown, timedOut: boolean, aborted: boolean) {
  const errorClass = timedOut
    ? "timeout"
    : e instanceof AiIncompleteError
      ? "AiIncompleteError"
      : e instanceof AiSafetyBlockedError
        ? "AiSafetyBlockedError"
        : aborted
          ? "aborted"
          : "other";
  const errorName = e instanceof Error ? e.name : e === undefined ? null : typeof e;
  const status = (e as { status?: unknown } | null)?.status;
  return { errorClass, errorName, ...(typeof status === "number" ? { status } : {}) };
}

/** provider 用 0 表示拿不到用量；日志里记 null。 */
const tokens = (n: number | undefined) => (typeof n === "number" && n > 0 ? n : null);

/**
 * 对话总流程：安全预检（命中则只回求助文字，不扣不锁）→ 加锁 → 预扣 → 流式调模型 →
 * 星曜核对（有不符再补一段小字）→ [DONE] → 解锁。任何失败（模型错、安全拦截、截断、超时、
 * 客户端取消）都写 interrupted（客户端已断开则不写）、退还一次、解锁。
 */
export async function runChat(db: Db, deps: ChatDeps, input: ChatInput): Promise<ChatResult> {
  const { now } = deps;
  const { userId } = input;
  const recent = input.messages.slice(-MAX_MESSAGES);

  const lastUser = [...recent].reverse().find((m) => m.role === "user");
  if (selfHarmPrecheck(lastUser?.content ?? "")) return { kind: "stream", body: sseOnce(crisisMessage()) };

  if (!(await acquireLock(db, userId, now))) return { kind: "in_progress" };
  let reserved: Awaited<ReturnType<typeof reserve>>;
  try {
    reserved = await reserve(db, userId, limitFor(input, deps.defaultLimit), deps.globalLimit, now);
  } catch (e) {
    await releaseLock(db, userId);
    throw e;
  }
  if (reserved !== "ok") {
    await releaseLock(db, userId);
    return { kind: reserved };
  }

  const messages: Msg[] = [{ role: "user", content: `【命盘材料】\n${input.material}` }, ...recent];

  // 请求中止与客户端取消都中止这里；也交给 provider。
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  if (input.signal.aborted) ac.abort();
  else input.signal.addEventListener("abort", onAbort, { once: true });

  let cancelled = false;
  let settled: Promise<void> | undefined;

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (s: string) => {
        if (cancelled || input.signal.aborted) return;
        try {
          controller.enqueue(enc.encode(s));
        } catch {
          cancelled = true;
        }
      };
      settled = run(write).finally(() => {
        input.signal.removeEventListener("abort", onAbort);
        if (!cancelled) {
          try {
            controller.close();
          } catch {
            /* 已关闭 */
          }
        }
      });
    },
    cancel() {
      cancelled = true;
      ac.abort();
      return settled;
    },
  });

  async function run(write: (s: string) => void): Promise<void> {
    const started = Date.now();
    let usage: Partial<AiUsage> = {};
    let ok = false;
    let error: unknown;
    let timedOut = false;
    let mismatches: StarMismatch[] = [];
    let firstTokenMs: number | null = null;
    const timer = setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, deps.timeoutMs ?? CHAT_TIMEOUT_MS);
    try {
      const stream = deps.provider.stream({
        system: input.system,
        messages,
        maxOutputTokens: deps.maxOutputTokens,
        signal: ac.signal,
      });
      let text = "";
      try {
        for await (const chunk of stream) {
          if (ac.signal.aborted) break;
          if (firstTokenMs === null && chunk.text) firstTokenMs = Date.now() - started;
          text += chunk.text;
          write(delta(chunk.text));
        }
      } finally {
        try {
          usage = stream.usage();
        } catch {
          /* 用量未知 */
        }
      }
      if (!ac.signal.aborted) {
        if (input.chart) mismatches = checkStars(text, input.chart);
        const note = starFootnote(mismatches);
        if (note) write(delta(note));
        write(DONE);
        ok = true;
      }
    } catch (e) {
      error = e;
    } finally {
      clearTimeout(timer);
    }

    // 只记元数据：不含提问、回答、出生信息。
    console.info(
      JSON.stringify({
        evt: "ai_call",
        route: input.route,
        ok,
        ...(ok ? {} : errorFields(error, timedOut, ac.signal.aborted)),
        ms: Date.now() - started,
        firstTokenMs,
        promptTokens: tokens(usage.promptTokens),
        outputTokens: tokens(usage.outputTokens),
        thoughtsTokens: tokens(usage.thoughtsTokens),
        groundingWarning: mismatches.length > 0,
      }),
    );

    if (!ok) {
      write(INTERRUPTED);
      try {
        await refund(db, userId, now);
      } catch (e) {
        console.info(JSON.stringify({ evt: "refund_failed", error: e instanceof Error ? e.name : "unknown" }));
      }
    }
    try {
      await releaseLock(db, userId);
    } catch (e) {
      console.info(JSON.stringify({ evt: "release_failed", error: e instanceof Error ? e.name : "unknown" }));
    }
  }

  return { kind: "stream", body };
}

/** 两个对话路由共用的依赖；route.ts 只负责装配，测试可注入。 */
export type ChatRouteDeps = {
  getUser: () => Promise<AllowedUser | null>;
  getDb: () => Db;
  getQuery: () => DatasetQuery;
  getProvider: (req: Request) => AiProvider;
  limits: () => Limits;
  maxOutputTokens: () => number;
  now?: () => Date;
  timeoutMs?: number;
  /** 最终版数据集大限 / 流年解读；未配置 R2 时不传 */
  flowReading?: (b: BirthInfo & { leapMonthPolicy?: LunarMonthPolicy }, req: FlowReadingRequest) => Promise<FlowReadingResult>;
};

export const badRequest = () => Response.json({ error: "bad_request" }, { status: 400 });
export const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401 });

/** 读 JSON 请求体；不是合法 JSON 返回 undefined。 */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

/** 已登录用户跑一次对话，并把结果换成 HTTP 响应。 */
export async function chatResponse(
  req: Request,
  deps: ChatRouteDeps,
  user: AllowedUser,
  now: Date,
  input: Omit<ChatInput, "userId" | "dailyLimit" | "signal">,
): Promise<Response> {
  const { defaultLimit, globalLimit } = deps.limits();
  const result = await runChat(
    deps.getDb(),
    {
      provider: deps.getProvider(req),
      now,
      defaultLimit,
      globalLimit,
      maxOutputTokens: deps.maxOutputTokens(),
      timeoutMs: deps.timeoutMs,
    },
    { ...input, userId: user.userId, dailyLimit: user.dailyLimit, signal: req.signal },
  );
  switch (result.kind) {
    case "in_progress":
      return Response.json({ reason: "in_progress" }, { status: 409 });
    case "user_exhausted":
      return Response.json({ reason: "user_limit" }, { status: 429 });
    case "global_exhausted":
      return Response.json({ reason: "global_limit" }, { status: 429 });
    case "stream":
      return new Response(result.body, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
          "X-Content-Type-Options": "nosniff",
          "X-Accel-Buffering": "no",
        },
      });
  }
}
