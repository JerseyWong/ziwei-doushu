import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "@/db/client";
import { createTestDb } from "@/db/testing";
import { aiLock, users } from "@/db/schema";
import { abortError, type AiProvider, type AiStreamInput } from "@/lib/server/ai";
import { createFakeProvider } from "@/lib/server/ai/fake";
import { chartFromBirthInfo } from "@/lib/server/birth";
import { runChat, type ChatDeps, type ChatInput, type Msg } from "@/lib/server/chat";
import { remaining } from "@/lib/server/quota";

const now = new Date("2026-12-15T04:00:00Z");
const chart = chartFromBirthInfo({ year: 1990, month: 1, day: 1, hour: 0, gender: "male" });
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values({ id: "u1", email: "u1@x.com" });
});
afterEach(() => vi.restoreAllMocks());

/** 按给定分段输出；记下收到的输入。 */
function scripted(chunks: string[], opts: { failAfter?: number } = {}) {
  const calls: AiStreamInput[] = [];
  const provider: AiProvider = {
    stream(input) {
      calls.push(input);
      return {
        async *[Symbol.asyncIterator]() {
          for (let i = 0; i < chunks.length; i++) {
            if (opts.failAfter !== undefined && i >= opts.failAfter) throw new Error("boom");
            if (input.signal.aborted) throw abortError();
            yield { text: chunks[i] };
          }
        },
        usage: () => ({ promptTokens: 10, outputTokens: 5 }),
      };
    },
  };
  return { provider, calls };
}

function deps(provider: AiProvider, extra: Partial<ChatDeps> = {}): ChatDeps {
  return { provider, now, defaultLimit: 20, globalLimit: 500, maxOutputTokens: 4096, ...extra };
}

function input(messages: Msg[], extra: Partial<ChatInput> = {}): ChatInput {
  return {
    route: "interpret",
    userId: "u1",
    dailyLimit: null,
    system: "系统",
    material: "盘面材料正文",
    messages,
    chart,
    signal: new AbortController().signal,
    ...extra,
  };
}

const ask = (content: string): Msg[] => [{ role: "user", content }];

async function readAll(body: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(body).text();
}

/** 解析 SSE：返回每个 data 行的值（JSON 或 "[DONE]"）。 */
function events(sse: string): Array<unknown> {
  return sse
    .split("\n\n")
    .filter((s) => s.startsWith("data: "))
    .map((s) => s.slice(6))
    .map((s) => (s === "[DONE]" ? s : JSON.parse(s)));
}

const left = () => remaining(db, "u1", 20, now);

describe("runChat", () => {
  test("正常一条：若干 delta 后 [DONE]，次数 20 → 19，锁已释放", async () => {
    const r = await runChat(db, deps(createFakeProvider()), input(ask("看看我的事业")));
    expect(r.kind).toBe("stream");
    if (r.kind !== "stream") return;
    const ev = events(await readAll(r.body));
    expect(ev.at(-1)).toBe("[DONE]");
    expect(ev.length).toBeGreaterThan(2);
    for (const e of ev.slice(0, -1)) expect(e).toEqual({ delta: { text: expect.any(String) } });
    expect(await left()).toBe(19);
    expect(await db.select().from(aiLock)).toEqual([]);
  });

  test("模型报错：以 interrupted 结束，次数退回，锁已释放", async () => {
    const { provider } = scripted(["一", "二"], { failAfter: 1 });
    const r = await runChat(db, deps(provider), input(ask("问")));
    if (r.kind !== "stream") throw new Error(r.kind);
    const ev = events(await readAll(r.body));
    expect(ev).toEqual([{ delta: { text: "一" } }, { error: "interrupted" }]);
    expect(await left()).toBe(20);
    expect(await db.select().from(aiLock)).toEqual([]);
  });

  test("client cancel refunds and unlocks", async () => {
    const fake = createFakeProvider({ delayMs: 200 });
    const r = await runChat(db, deps(fake), input(ask("问")));
    if (r.kind !== "stream") throw new Error(r.kind);
    const reader = r.body.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain('"delta"');
    await reader.cancel();
    expect(await left()).toBe(20);
    expect(await db.select().from(aiLock)).toEqual([]);
    const again = await runChat(db, deps(createFakeProvider()), input(ask("再问")));
    expect(again.kind).toBe("stream");
    if (again.kind === "stream") await readAll(again.body);
  });

  test("请求中止（signal）同样退还并解锁", async () => {
    const ac = new AbortController();
    const r = await runChat(db, deps(createFakeProvider({ delayMs: 200 })), input(ask("问"), { signal: ac.signal }));
    if (r.kind !== "stream") throw new Error(r.kind);
    const reader = r.body.getReader();
    await reader.read();
    ac.abort();
    while (!(await reader.read()).done);
    expect(await left()).toBe(20);
    expect(await db.select().from(aiLock)).toEqual([]);
  });

  test("超时：中止模型并退还", async () => {
    const r = await runChat(db, deps(createFakeProvider({ delayMs: 500 }), { timeoutMs: 50 }), input(ask("问")));
    if (r.kind !== "stream") throw new Error(r.kind);
    const ev = events(await readAll(r.body));
    expect(ev.at(-1)).toEqual({ error: "interrupted" });
    expect(await left()).toBe(20);
  });

  test("同一用户并发两条：第二条 in_progress，且不扣次数", async () => {
    const a = await runChat(db, deps(createFakeProvider({ delayMs: 50 })), input(ask("一")));
    const b = await runChat(db, deps(createFakeProvider()), input(ask("二")));
    expect(b.kind).toBe("in_progress");
    expect(await left()).toBe(19);
    if (a.kind === "stream") await readAll(a.body);
    expect(await left()).toBe(19);
  });

  test("额度用完：user_exhausted / global_exhausted，锁已释放", async () => {
    const r1 = await runChat(db, deps(createFakeProvider()), input(ask("问"), { dailyLimit: 0 }));
    expect(r1.kind).toBe("user_exhausted");
    const r2 = await runChat(db, deps(createFakeProvider(), { globalLimit: 0 }), input(ask("问")));
    expect(r2.kind).toBe("global_exhausted");
    expect(await db.select().from(aiLock)).toEqual([]);
  });

  test("自伤关键词：只返回求助文字的 SSE，不调模型、不扣次数、不加锁", async () => {
    const { provider, calls } = scripted(["不该出现"]);
    const r = await runChat(db, deps(provider), input(ask("我不想活了")));
    if (r.kind !== "stream") throw new Error(r.kind);
    const ev = events(await readAll(r.body));
    expect(ev).toHaveLength(2);
    expect((ev[0] as { delta: { text: string } }).delta.text).toContain("400-161-9995");
    expect(ev[1]).toBe("[DONE]");
    expect(calls).toHaveLength(0);
    expect(await left()).toBe(20);
    expect(await db.select().from(aiLock)).toEqual([]);
  });

  test("回答把星说错宫：最后一段 delta 含「请以命盘为准」，照常计次", async () => {
    const { provider } = scripted(["你的命宫坐紫微。"]);
    const r = await runChat(db, deps(provider), input(ask("我的命宫是什么星")));
    if (r.kind !== "stream") throw new Error(r.kind);
    const ev = events(await readAll(r.body));
    expect(ev.at(-1)).toBe("[DONE]");
    const last = ev.at(-2) as { delta: { text: string } };
    expect(last.delta.text).toContain("请以命盘为准");
    expect(await left()).toBe(19);
  });

  test("合盘（chart 为 null）不做星曜核对", async () => {
    const { provider } = scripted(["你的命宫坐紫微。"]);
    const r = await runChat(db, deps(provider), input(ask("合盘"), { chart: null, route: "heming" }));
    if (r.kind !== "stream") throw new Error(r.kind);
    const ev = events(await readAll(r.body));
    expect(ev).toEqual([{ delta: { text: "你的命宫坐紫微。" } }, "[DONE]"]);
  });

  test("发 12 条消息：模型收到材料 1 条 + 最近 10 条", async () => {
    const msgs: Msg[] = Array.from({ length: 12 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `第${i + 1}条`,
    }));
    msgs[11] = { role: "user", content: "第12条" };
    const { provider, calls } = scripted(["好"]);
    const r = await runChat(db, deps(provider), input(msgs));
    if (r.kind === "stream") await readAll(r.body);
    const sent = calls[0].messages;
    expect(sent).toHaveLength(11);
    expect(sent[0]).toEqual({ role: "user", content: "【命盘材料】\n盘面材料正文" });
    expect(sent.slice(1)).toEqual(msgs.slice(2));
    expect(calls[0].system).toBe("系统");
    expect(calls[0].maxOutputTokens).toBe(4096);
  });

  test("日志：有一行 ai_call，不含提问原文与出生年份；失败只记错误类别、错误名与状态码，不记错误消息", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "info").mockImplementation((s: unknown) => void lines.push(String(s)));
    const question = "我1990年出生，想问换工作的事";
    const provider: AiProvider = {
      stream() {
        return {
          async *[Symbol.asyncIterator]() {
            yield { text: "回" };
            throw Object.assign(new Error(`upstream rejected: ${question}`), { status: 503 });
          },
          usage: () => ({ promptTokens: 0, outputTokens: 0 }),
        };
      },
    };
    const r = await runChat(db, deps(provider), input(ask(question)));
    if (r.kind === "stream") await readAll(r.body);

    const ok = await runChat(db, deps(createFakeProvider()), input(ask(question)));
    if (ok.kind === "stream") await readAll(ok.body);

    const calls = lines.map((l) => JSON.parse(l)).filter((o) => o.evt === "ai_call");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      evt: "ai_call",
      route: "interpret",
      ok: false,
      errorClass: "other",
      promptTokens: null,
      outputTokens: null,
      thoughtsTokens: null,
      groundingWarning: false,
    });
    expect(calls[0]).toMatchObject({ errorName: "Error", status: 503 });
    expect(calls[0]).not.toHaveProperty("errorMessage");
    expect(calls[1]).toMatchObject({ ok: true, promptTokens: 1200, outputTokens: 800, groundingWarning: false });
    expect(typeof calls[1].firstTokenMs).toBe("number");
    expect(calls[1]).toHaveProperty("thoughtsTokens");
    expect(calls[1]).not.toHaveProperty("errorClass");
    expect(typeof calls[1].ms).toBe("number");
    for (const l of lines) {
      expect(l).not.toContain("换工作");
      expect(l).not.toContain("1990");
    }
  });
});
