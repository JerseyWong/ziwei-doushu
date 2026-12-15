import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { readSse } from '../../lib/client/sse';
import { withOrigInput } from '../../lib/client/hemingPending';
import { savePendingBirth } from '../../lib/client/pendingBirth';

// Feed real byte chunks through the page's original reader callback.
const source = readFileSync(new URL('../../app/heming/page.tsx', import.meta.url), 'utf8');
const start = source.indexOf('  // 表单是否填齐');
const end = source.indexOf('  const cardStyle =', start);
assert.ok(start >= 0 && end > start);
const body = `export function makeRun(ctx) {
  const {chartA,chartB,formA,formB,generateChart,formToBirthInfo,setFormError,
    setAnalyzing,setAnalysis,setAnalysisError,setChartA,setChartB,fetch,
    setApiMissing,analysisRef,setNotice,setInterrupted,readSse,savePendingBirth,
    refreshQuota,abortRef,analyzingRef,MAX_QUESTION,withOrigInput} = ctx;
  const useCallback = (fn) => fn;
  ${source.slice(start, end)}
  return runAnalysis;
}`;
const moduleExports: Record<string, (ctx: object) => (q?: string) => Promise<void>> = {};
new Function('exports', 'setTimeout', ts.transpileModule(body, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(moduleExports, () => {});
const noop = () => {};
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
} });
const shared = () => ({
  setNotice: noop, setInterrupted: noop, readSse, savePendingBirth, withOrigInput, refreshQuota: noop,
  abortRef: { current: null }, analyzingRef: { current: false }, MAX_QUESTION: 500,
});
const form = { year: '1990', month: '1', day: '1', gender: 'male', clockHour: '8', clockMinute: '0' };
async function consume(chunks: Uint8Array[]) {
  let text = '';
  let failed = false;
  await moduleExports.makeRun({
    ...shared(),
    chartA: {}, chartB: {}, formA: form, formB: form,
    generateChart: async () => ({}), formToBirthInfo: () => ({}),
    setChartA: noop, setChartB: noop, setFormError: noop, setAnalyzing: noop,
    setAnalysis: (value: string) => { text = value; },
    setAnalysisError: (value: boolean) => { failed = value; },
    setApiMissing: noop, analysisRef: { current: null },
    fetch: async () => ({ status: 200, ok: true, body: new ReadableStream({
      start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); },
    }) }),
  })();
  assert.equal(failed, false);
  return text;
}
type Mock = { status: number; ok: boolean; json?: () => Promise<unknown>; body?: ReadableStream };
async function runWith(res: Mock, question?: string) {
  const out = { notice: null as null | { text: string; login?: boolean }, interrupted: false, text: '', refreshed: 0, body: null as null | Record<string, unknown> };
  const birthInfo = { year: 1990, month: 1, day: 1, hour: 4, gender: 'male', leapMonthPolicy: 'split' };
  await moduleExports.makeRun({
    ...shared(),
    formA: form, formB: form,
    generateChart: async () => ({ birthInfo }), formToBirthInfo: () => ({}),
    setChartA: noop, setChartB: noop, setFormError: noop, setAnalyzing: noop,
    setAnalysis: (v: string) => { out.text = v; }, setAnalysisError: noop, setApiMissing: noop,
    setNotice: (v: { text: string; login?: boolean } | null) => { out.notice = v; },
    setInterrupted: (v: boolean) => { out.interrupted = v; },
    refreshQuota: () => { out.refreshed++; },
    analysisRef: { current: null },
    fetch: async (_u: string, o: { body: string }) => { out.body = JSON.parse(o.body); return res; },
  })(question);
  return out;
}
const sse = (s: string) => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(s)); c.close(); } });
async function rejections() {
  store.clear();
  const r401 = await runWith({ status: 401, ok: false, json: async () => ({}) }, '感情如何');
  assert.ok(r401.body && !('chartA' in r401.body) && !('chartB' in r401.body));
  assert.equal((r401.body!.birthInfoA as { year: number }).year, 1990);
  assert.equal((r401.body!.birthInfoA as { leapMonthPolicy: string }).leapMonthPolicy, 'split');
  assert.equal(r401.notice?.login, true);
  const saved = JSON.parse(store.get('ziwei:pendingBirth')!);
  assert.equal(saved.kind, 'heming');
  assert.equal(saved.a.year, 1990);
  assert.equal(saved.question, '感情如何');
  assert.equal(saved.a.origInput.clockHour, 8);
  assert.equal(saved.b.origInput.year, 1990);
  assert.equal(r401.refreshed, 0);
  store.clear();
  const cases: [number, unknown, string][] = [
    [429, 'user_limit', '今日次数已用完，北京时间 0 点恢复'],
    [429, 'global_limit', '今天的试用名额已满，请明天再来'],
    [409, undefined, '上一条还在回答中'],
  ];
  for (const [status, reason, text] of cases) {
    const r = await runWith({ status, ok: false, json: async () => ({ reason }) });
    assert.equal(r.notice?.text, text);
    assert.equal(store.size, 0, 'only 401 saves pending birth');
  }
  const cut = await runWith({ status: 200, ok: true, body: sse('data: {"delta":{"text":"前半"}}\n\ndata: {"error":"interrupted"}\n\n') });
  assert.equal(cut.interrupted, true);
  assert.equal(cut.text, '前半');
  assert.equal(cut.refreshed, 1);
  const ok = await runWith({ status: 200, ok: true, body: sse('data: {"delta":{"text":"好"}}\n\ndata: [DONE]\n\n') });
  assert.equal(ok.interrupted, false);
  assert.equal(ok.refreshed, 1);
}
async function main() {
  for (const ending of ['\n', '\r\n']) {
    const bytes = new TextEncoder().encode(
      `data: {"delta":{"text":"你好"}}${ending}${ending}` +
      `data: {"delta":{"text":"世界"}}${ending}${ending}data: [DONE]${ending}${ending}`,
    );
    assert.equal(await consume([bytes]), '你好世界');
    for (let cut = 1; cut < bytes.length; cut++) {
      assert.equal(await consume([bytes.slice(0, cut), bytes.slice(cut)]), '你好世界', `byte split ${cut}`);
    }
    assert.equal(await consume(Array.from(bytes, byte => Uint8Array.of(byte))), '你好世界');
  }
  await rejections();
  console.log('Heming SSE byte-fragment regressions passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
