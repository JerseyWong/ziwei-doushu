import type { YunxianView } from './yunxian-context';

/** 排盘页的五个场景入口 */
export type Scenario = 'natal' | 'daxian' | 'liunian' | 'liuyue' | 'liuri';

export const SCENARIOS: { key: Scenario; title: string; sub: string }[] = [
  { key: 'natal', title: '本命盘', sub: '先天格局 · 一生' },
  { key: 'daxian', title: '大限', sub: '十年运' },
  { key: 'liunian', title: '流年', sub: '年运 · 可叠小限' },
  { key: 'liuyue', title: '流月', sub: '月运' },
  { key: 'liuri', title: '流日', sub: '日运 · 可选时辰' },
];

/** 运限层 → 所属场景（小限归流年，流时归流日） */
export function scenarioOf(view: YunxianView): Scenario {
  switch (view) {
    case 'mingpan': return 'natal';
    case 'daxian': return 'daxian';
    case 'liunian':
    case 'xiaoxian': return 'liunian';
    case 'liuyue': return 'liuyue';
    case 'liuri':
    case 'liushi': return 'liuri';
  }
}

/** 场景 → 默认运限层 */
export function viewOfScenario(s: Scenario): YunxianView {
  return s === 'natal' ? 'mingpan' : s;
}
