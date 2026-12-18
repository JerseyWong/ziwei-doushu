// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import InsightPanel from "@/components/InsightPanel";
import { generateChart } from "@/lib/ziwei/algorithm";
import type { FlowMoment } from "@/lib/ziwei/flow";
import type { Palace } from "@/lib/ziwei/types";
import type { YunxianView } from "@/lib/ziwei/yunxian-context";

// 排盘页右侧面板：命盘分析（数据集）+ AI 对话。fetch 全部用替身。

const chart = generateChart({ year: 1990, month: 6, day: 15, hour: 4, gender: "male" });
const palace = (name: string): Palace => chart.palaces.find((p) => p.name === name)!;

type Call = { url: string; body: any };
let calls: Call[] = [];
let quota: unknown;
/** 每个 topic 的分析响应；值为函数时由测试控制何时返回。 */
let analysisReply: (topic: string) => Promise<Response>;
let interpretReply: () => Promise<Response>;
let flowReply: (body: any) => Promise<Response>;

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });

function sse(chunks: string[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const s of chunks) c.enqueue(enc.encode(s));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
const delta = (t: string) => `data: ${JSON.stringify({ delta: { text: t } })}\n\n`;

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  calls = [];
  quota = { loggedIn: true, remaining: 20, limit: 20, isAdmin: false };
  analysisReply = async (topic) => json({ found: true, topic, text: `**【${topic}】**\n${topic} 的正文` });
  interpretReply = async () => sse([delta("你好"), delta("，世界"), "data: [DONE]\n\n"]);
  flowReply = async (body) => json({
    found: true,
    reading: body.kind === "daxian"
      ? { kind: "daxian", step: 4, age: [36, 45], palace: "福德", c: { overview: "大限总览正文", career: "大限事业正文" } }
      : { kind: "liunian", age: body.age, year: 2026, palace: "子女", stem: "丙", sihua: ["天同", "天机", "文昌", "廉贞"], c: { overview: "流年总览正文", career: "流年事业正文" } },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, body });
      if (url.startsWith("/api/quota")) return json(quota);
      if (url.startsWith("/api/analysis")) return analysisReply(body.topic);
      if (url.startsWith("/api/interpret")) return interpretReply();
      if (url.startsWith("/api/flow-reading")) return flowReply(body);
      return json({}, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const urls = (prefix: string) => calls.filter((c) => c.url.startsWith(prefix));

const M2027: FlowMoment = { year: 2027, month: 1, leap: false, day: 1, hour: 0 };
let timeChanges: Array<[YunxianView, FlowMoment]> = [];
const onTimeChange = (v: YunxianView, m: FlowMoment) => { timeChanges.push([v, m]); };
beforeEach(() => { timeChanges = []; });

/** 本命盘视图挂载：命盘分析标签页显示 13 个方面 */
function panel(selectedPalace: Palace | null, view: YunxianView = "mingpan", moment: FlowMoment = M2027) {
  return <InsightPanel chart={chart} selectedPalace={selectedPalace} view={view} moment={moment} onTimeChange={onTimeChange} />;
}
function mount(selectedPalace: Palace | null = null) {
  return render(panel(selectedPalace));
}
/** 切到「问 AI」标签页 */
const openAi = () => fireEvent.click(screen.getByRole("tab", { name: "问 AI" }));
const topicTabs = () => within(screen.getByRole("tablist", { name: "命盘分析方面" })).getAllByRole("tab");

describe("InsightPanel 命盘分析 + AI 对话", () => {
  test("挂载后只请求命格总览分析，从不自动请求 AI；出生信息原样用 chart.birthInfo", async () => {
    mount();
    await screen.findByText("overview 的正文");
    expect(urls("/api/analysis").map((c) => c.body.topic)).toEqual(["overview"]);
    expect(urls("/api/analysis")[0].body.birthInfo).toEqual(JSON.parse(JSON.stringify(chart.birthInfo)));
    expect(urls("/api/interpret")).toHaveLength(0);
    expect(screen.getByRole("tab", { name: "命格总览" }).getAttribute("aria-selected")).toBe("true");
    expect(topicTabs()).toHaveLength(13);
    // 右栏两个标签页，默认在「命盘分析」
    expect(screen.getByRole("tab", { name: "命盘分析" }).getAttribute("aria-selected")).toBe("true");
    // 数据集署名（DATASET-LICENSE）：名称版本、来源、作者、许可链接
    const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(href("紫微斗数开源解读数据集 v5.0")).toBe("https://github.com/Renhuai123/ziwei-doushu");
    expect(href("Ouranic")).toBe("https://ouranic.cn");
    expect(href("CC BY 4.0")).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(screen.getByText(/作者 王多鱼AI/)).toBeTruthy();
  });

  test("选中夫妻宫后请求 love，标签「感情婚姻」高亮", async () => {
    const r = mount();
    await screen.findByText("overview 的正文");
    r.rerender(panel(palace("夫妻")));
    await screen.findByText("love 的正文");
    expect(urls("/api/analysis").map((c) => c.body.topic)).toEqual(["overview", "love"]);
    expect(screen.getByRole("tab", { name: "感情婚姻" }).getAttribute("aria-selected")).toBe("true");
    expect(urls("/api/interpret")).toHaveLength(0);
  });

  test("analysis-race：先点事业再点财富，事业响应晚到也不覆盖财富", async () => {
    const career = deferred<Response>();
    const base = analysisReply;
    analysisReply = (topic) => (topic === "career" ? career.promise : base(topic));
    mount();
    await screen.findByText("overview 的正文");
    fireEvent.click(screen.getByRole("tab", { name: "事业职业" }));
    fireEvent.click(screen.getByRole("tab", { name: "财富运势" }));
    await screen.findByText("wealth 的正文");
    await act(async () => {
      career.resolve(json({ found: true, topic: "career", text: "career 的正文" }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByText("wealth 的正文")).toBeTruthy();
    expect(screen.queryByText("career 的正文")).toBeNull();
    expect(screen.getByRole("tab", { name: "财富运势" }).getAttribute("aria-selected")).toBe("true");
  });

  test("未登录：两个标签页都显示「登录后查看」，不请求分析", async () => {
    quota = { loggedIn: false };
    mount();
    await waitFor(() => expect(screen.getAllByText("登录后查看")).toHaveLength(2));
    openAi();
    expect(screen.getByRole("region", { name: "AI 对话" }).textContent).toContain("登录后查看");
    expect(urls("/api/analysis")).toHaveLength(0);
    expect(urls("/api/interpret")).toHaveLength(0);
  });

  test("范围外显示数据集收录范围提示", async () => {
    analysisReply = async () => json({ found: false, reason: "out_of_range" });
    mount();
    await screen.findByText("数据集仅收录 1950–2050 年出生");
  });

  test("点「让 AI 展开讲讲」才请求 AI，并自动切到「问 AI」；请求体含 topic、时刻、view 与原样出生信息", async () => {
    mount();
    await screen.findByText("overview 的正文");
    fireEvent.click(screen.getByRole("tab", { name: "事业职业" }));
    await screen.findByText("career 的正文");
    expect(urls("/api/interpret")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /让 AI 展开讲讲/ }));
    await screen.findByText("你好，世界");
    expect(screen.getByRole("tab", { name: "问 AI" }).getAttribute("aria-selected")).toBe("true");
    const reqs = urls("/api/interpret");
    expect(reqs).toHaveLength(1);
    expect(reqs[0].body).toMatchObject({
      topic: "career",
      liunianYear: 2027,
      view: "mingpan",
      month: 1, leapMonth: false, day: 1, hour: 0,
      messages: [{ role: "user", content: "请在【事业职业】这部分解读的基础上，结合我的命盘展开讲讲。" }],
    });
    expect(reqs[0].body.birthInfo).toEqual(JSON.parse(JSON.stringify(chart.birthInfo)));
    // 结束后刷新剩余次数
    await waitFor(() => expect(urls("/api/quota").length).toBeGreaterThanOrEqual(2));
  });

  test("流中断：显示「解读中断，本次不计次数」并保留已输出部分", async () => {
    interpretReply = async () => sse([delta("前半段"), `data: ${JSON.stringify({ error: "interrupted" })}\n\n`]);
    mount();
    await screen.findByText("overview 的正文");
    openAi();
    fireEvent.change(screen.getByPlaceholderText(/追问/), { target: { value: "事业如何？" } });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await screen.findByText("解读中断，本次不计次数");
    expect(screen.getByText("前半段")).toBeTruthy();
  });

  test.each([
    [429, { reason: "user_limit" }, "今日次数已用完，北京时间 0 点恢复"],
    [429, { reason: "global_limit" }, "今天的试用名额已满，请明天再来"],
    [409, {}, "上一条还在回答中"],
  ])("状态 %i %j 显示对应提示", async (status, body, text) => {
    interpretReply = async () => json(body, status);
    mount();
    await screen.findByText("overview 的正文");
    openAi();
    fireEvent.change(screen.getByPlaceholderText(/追问/), { target: { value: "事业如何？" } });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await screen.findByText(text);
  });

  test("AI 回答末尾的 <small>注：…</small> 显示为注释而不露出标签", async () => {
    interpretReply = async () => sse([delta("正文\n\n<small>注：盘中没有某星。</small>"), "data: [DONE]\n\n"]);
    mount();
    await screen.findByText("overview 的正文");
    openAi();
    fireEvent.change(screen.getByPlaceholderText(/追问/), { target: { value: "问" } });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    const note = await screen.findByText("注：盘中没有某星。");
    expect(note.tagName).toBe("SMALL");
    expect(document.body.textContent).not.toContain("<small>");
  });
  test("正文标题显示对应宫位与主星，命宫不重复「宫」字", async () => {
    const r = mount();
    await screen.findByText("overview 的正文");
    const majors = (name: string) => palace(name).stars.filter((x) => x.type === "major").map((x) => x.name);
    const label = (stars: string[]) => (stars.length ? stars.join(" ") : "空宫");
    expect(screen.getByText(`命宫 · ${label(majors("命宫"))}`)).toBeTruthy();
    expect(document.body.textContent).not.toContain("命宫宫");
    r.rerender(panel(palace("疾厄")));
    await screen.findByText("health 的正文");
    expect(screen.getByRole("heading", { name: "健康状况" })).toBeTruthy();
    expect(screen.getByText(`疾厄宫 · ${label(majors("疾厄"))}`)).toBeTruthy();
  });

  test("未提问时显示示例问题与剩余次数；点示例问题才请求 AI，之后示例问题收起", async () => {
    mount();
    await screen.findByText("overview 的正文");
    openAi();
    expect(screen.getByText(/今日剩余 20 次/)).toBeTruthy();
    expect(urls("/api/interpret")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "我适合什么样的工作？" }));
    await screen.findByText("你好，世界");
    const reqs = urls("/api/interpret");
    expect(reqs).toHaveLength(1);
    expect(reqs[0].body.messages).toEqual([{ role: "user", content: "我适合什么样的工作？" }]);
    expect(screen.queryByRole("button", { name: "感情上要注意什么？" })).toBeNull();
  });

  test("流月视图：命盘分析默认是运限要点（不请求数据集），可切回本命分析", async () => {
    const moment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };
    render(panel(null, "liuyue", moment));
    await screen.findByTestId("flow-highlights");
    expect(screen.getByText(/流月命宫在/)).toBeTruthy();
    expect(urls("/api/analysis")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "本命分析" }));
    await screen.findByText("overview 的正文");
    fireEvent.click(screen.getByRole("button", { name: "运限要点" }));
    // 逐日一览：点一行切到该日流日
    fireEvent.click(screen.getByRole("button", { name: /^初五/ }));
    expect(timeChanges.at(-1)).toEqual(["liuri", { ...moment, day: 5 }]);
  });

  test("流年视图：默认显示流年解读（倪师小限看法），按虚岁请求；可切运限要点；切到大限按同一虚岁取该步", async () => {
    const moment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };
    const { rerender } = render(panel(null, "liunian", moment));
    await screen.findByText("流年总览正文");
    expect(screen.getByRole("button", { name: "流年解读" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/2026 年 · 虚岁 37 · 小限在本命子女宫 · 丙年四化 天同禄 天机权 文昌科 廉贞忌/)).toBeTruthy();
    expect(urls("/api/flow-reading")[0].body).toEqual({ birthInfo: chart.birthInfo, kind: "liunian", age: 37 });
    fireEvent.click(screen.getByRole("tab", { name: /事业职业/ }));
    await screen.findByText("流年事业正文");
    expect(urls("/api/flow-reading")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "运限要点" }));
    await screen.findByTestId("flow-highlights");
    rerender(panel(null, "daxian", moment));
    await screen.findByText("大限事业正文");
    expect(screen.getByText(/第 4 步大限 · 36–45 岁 · 落本命福德宫/)).toBeTruthy();
    expect(urls("/api/flow-reading").at(-1)!.body).toMatchObject({ kind: "daxian", age: 37 });
  });

  test("流年解读读不到：未开放 / 超出范围有提示", async () => {
    flowReply = async () => json({ found: false, reason: "not_configured" });
    render(panel(null, "liunian", { year: 2026, month: 3, leap: false, day: 15, hour: 6 }));
    await screen.findByText("大限、流年解读暂未开放。");
  });

  test("流月视图：示例问题按月份出，请求带上农历月日时", async () => {
    const moment = { year: 2026, month: 3, leap: false, day: 15, hour: 6 };
    render(panel(null, "liuyue", moment));
    openAi();
    fireEvent.click(screen.getByRole("button", { name: "2026 年三月运势怎么样？" }));
    await screen.findByText("你好，世界");
    expect(urls("/api/interpret")[0].body).toMatchObject({
      view: "liuyue", liunianYear: 2026, month: 3, leapMonth: false, day: 15, hour: 6,
    });
    expect(timeChanges).toHaveLength(0);
  });

  test("提问提到别的年份：命盘切到该流年，请求按新时间发，提问下方可「切回」", async () => {
    render(panel(null, "liunian", { year: 2026, month: 3, leap: false, day: 15, hour: 6 }));
    openAi();
    fireEvent.change(screen.getByPlaceholderText(/追问/), { target: { value: "2028 年财运怎样？" } });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
    await screen.findByText("你好，世界");
    expect(timeChanges[0][0]).toBe("liunian");
    expect(timeChanges[0][1].year).toBe(2028);
    expect(urls("/api/interpret")[0].body).toMatchObject({ view: "liunian", liunianYear: 2028 });
    expect(screen.getByText(/命盘已切到 2028 流年/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "切回" }));
    expect(timeChanges[1]).toEqual(["liunian", { year: 2026, month: 3, leap: false, day: 15, hour: 6 }]);
  });
});
