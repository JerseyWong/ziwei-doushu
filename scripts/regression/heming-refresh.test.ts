import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { readSse } from '../../lib/client/sse';
import { withOrigInput } from '../../lib/client/hemingPending';
import { savePendingBirth } from '../../lib/client/pendingBirth';
import { formToBirthInfo } from '../../lib/ziwei/share';
import type { BirthInfo } from '../../lib/ziwei/types';

// Exercise the actual request callback across two renders, without a private backend.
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
const form = { year: '1990', month: '1', day: '1', clockHour: '8', clockMinute: '0',
  gender: 'male' as const, unknownTime: false, name: 'A', province: '', city: '', longitude: 120 };
let chartA: unknown = null;
let chartB: unknown = null;
let currentForm = { ...form };
const requests: { birthInfoA: BirthInfo; birthInfoB: BirthInfo; chartA?: unknown }[] = [];
const context = () => ({
  ...shared(),
  chartA, chartB, formA: currentForm, formB: { ...form, name: 'B' }, formToBirthInfo,
  generateChart: async (birthInfo: BirthInfo) => ({ birthInfo }),
  setChartA: (value: unknown) => { chartA = value; },
  setChartB: (value: unknown) => { chartB = value; },
  setFormError: noop, setAnalyzing: noop, setAnalysis: noop, setAnalysisError: noop,
  setApiMissing: noop, analysisRef: { current: null },
  fetch: async (_url: string, options: { body: string }) => {
    requests.push(JSON.parse(options.body));
    return { status: 200, ok: true, body: new ReadableStream({ start(controller) { controller.close(); } }) };
  },
});
async function main() {
  await moduleExports.makeRun(context())();
  currentForm = { ...form, year: '1991' };
  await moduleExports.makeRun(context())();
  assert.equal(requests.length, 2);
  assert.equal('chartA' in requests[0], false, 'request must not carry the chart');
  assert.equal(requests[0].birthInfoA.year, 1990);
  assert.equal(requests[1].birthInfoA.year, 1991, 'the second request must use edited birth data');
  assert.equal(requests[1].birthInfoB.name, 'B');
  console.log('Heming edited-form request regression passed');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
