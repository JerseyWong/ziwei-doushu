/**
 * 运限落宫与「时间游标」— 小限 / 流月 / 流日 / 流时
 *
 * 全页只有一个农历时刻 FlowMoment，各档运限都按它取值，保证大限、流年、流月……互相对得上。
 *
 * 落宫口径与 iztro `horoscope()` 逐条一致（tests/unit/flow.test.ts 逐年逐月对照）：
 * - 虚岁 = 流年 − 农历生年 + 1
 * - 小限：生年支三合定起宫（申子辰→戌、寅午戌→辰、巳酉丑→未、亥卯未→丑），男顺女逆一岁一宫
 * - 流月正月宫 = 流年支 − (生月 − 1) + 生时支（生月为闰月且生日 > 15 按下月），之后每月顺一宫；
 *   目标月为闰月且日 > 15 按下月。与倪师《天纪》P37「先找斗君、斗君起子顺数到流年支为正月」结果相同。
 * - 流日宫 = 流月宫 + (日 − 1)；流时宫 = 流日宫 + 时支
 */
import { Lunar, LunarYear, Solar } from 'lunar-javascript';
import { BRANCHES, STEMS } from './constants';
import {
  buildStarSiHuaMap,
  getDaXianSiHua,
  getLiuRiSiHua,
  getLiuShiSiHua,
  getLiuYueSiHua,
} from './sihua';
import type { SiHua, ZiweiChart } from './types';
import {
  CHILDHOOD_DAXIAN_INDEX,
  getChildhoodDaXianPalace,
  getDaXianIndexForYear,
  getDaXianStartYear,
  isChildhoodYear,
  type YunxianView,
} from './yunxian-context';

/** 农历时刻：year 为农历年；month 1–12；leap 表示闰月；hour 为时辰支 0=子…11=亥 */
export interface FlowMoment {
  year: number;
  month: number;
  leap: boolean;
  day: number;
  hour: number;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export const LUNAR_MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
const DAY_TENS = ['初', '十', '廿', '三'];
const DAY_UNITS = ['十', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function lunarMonthName(month: number, leap = false): string {
  return `${leap ? '闰' : ''}${LUNAR_MONTH_NAMES[month - 1] ?? `${month}月`}`;
}

export function lunarDayName(day: number): string {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  return `${DAY_TENS[Math.floor(day / 10)]}${DAY_UNITS[day % 10]}`;
}

export function hourName(hour: number): string {
  return `${BRANCHES[mod12(hour)]}时`;
}

/** 公历时刻 → 农历时刻（23 点算次日子时，与排盘早晚子时口径无关：流时只看时支） */
export function momentFromDate(date: Date = new Date()): FlowMoment {
  const h = date.getHours();
  const base = h === 23 ? new Date(date.getTime() + 60 * 60 * 1000) : date;
  const lunar = Solar.fromDate(base).getLunar();
  const m = lunar.getMonth();
  return { year: lunar.getYear(), month: Math.abs(m), leap: m < 0, day: lunar.getDay(), hour: Math.floor((h + 1) / 2) % 12 };
}

export interface LunarMonthInfo {
  month: number;
  leap: boolean;
  days: number;
}

/** 某农历年的全部月份（含闰月，按先后排列） */
export function monthsOfYear(year: number): LunarMonthInfo[] {
  return LunarYear.fromYear(year)
    .getMonthsInYear()
    .filter((m) => m.getYear() === year)
    .map((m) => ({ month: Math.abs(m.getMonth()), leap: m.getMonth() < 0, days: m.getDayCount() }));
}

/** 把时刻收拢到该农历年真实存在的月日（闰月不存在回落正常月，日数超出取月末） */
export function normalizeMoment(m: FlowMoment): FlowMoment {
  return { ...clampToYear(m), hour: mod12(Math.trunc(m.hour)) };
}

function clampToYear(m: FlowMoment): FlowMoment {
  const months = monthsOfYear(m.year);
  const hit = months.find((x) => x.month === m.month && x.leap === m.leap)
    ?? months.find((x) => x.month === m.month && !x.leap)
    ?? months[0];
  return { ...m, month: hit.month, leap: hit.leap, day: Math.min(Math.max(1, m.day), hit.days) };
}

export function stepYear(m: FlowMoment, delta: number): FlowMoment {
  return clampToYear({ ...m, year: m.year + delta });
}

export function stepMonth(m: FlowMoment, delta: number): FlowMoment {
  let year = m.year;
  let months = monthsOfYear(year);
  let i = months.findIndex((x) => x.month === m.month && x.leap === m.leap);
  if (i < 0) i = 0;
  i += delta;
  while (i < 0) { year -= 1; months = monthsOfYear(year); i += months.length; }
  while (i >= months.length) { i -= months.length; year += 1; months = monthsOfYear(year); }
  const t = months[i];
  return { ...m, year, month: t.month, leap: t.leap, day: Math.min(m.day, t.days) };
}

export function stepDay(m: FlowMoment, delta: number): FlowMoment {
  const l = Lunar.fromYmd(m.year, m.leap ? -m.month : m.month, m.day).next(delta);
  const mm = l.getMonth();
  return { ...m, year: l.getYear(), month: Math.abs(mm), leap: mm < 0, day: l.getDay() };
}

export function stepHour(m: FlowMoment, delta: number): FlowMoment {
  const total = m.hour + delta;
  const dayShift = Math.floor(total / 12);
  const moved = dayShift === 0 ? m : stepDay(m, dayShift);
  return { ...moved, hour: mod12(total) };
}

/** 大限步进：跳到目标大限的第一年（童限视为第 −1 步） */
export function stepDaXian(chart: ZiweiChart, m: FlowMoment, delta: number): FlowMoment {
  let idx = getDaXianIndexForYear(chart, m.year);
  if (idx < 0) idx = isChildhoodYear(chart, m.year) ? -1 : (m.year < chart.lunarInfo.lunarYear ? -1 : chart.daXians.length);
  const target = Math.max(0, Math.min(chart.daXians.length - 1, idx + delta));
  const startYear = getDaXianStartYear(chart, target);
  if (startYear === null || target === idx) return m;
  return stepYear(m, startYear - m.year);
}

// ─── 落宫 ─────────────────────────────────────────────────────

export function nominalAge(chart: ZiweiChart, year: number): number {
  return Math.trunc(year) - chart.lunarInfo.lunarYear + 1;
}

/** 生年支 → 小限 1 岁起宫 */
const XIAOXIAN_START: Record<number, number> = {
  8: 10, 0: 10, 4: 10,   // 申子辰 → 戌
  2: 4, 6: 4, 10: 4,     // 寅午戌 → 辰
  5: 7, 9: 7, 1: 7,      // 巳酉丑 → 未
  11: 1, 3: 1, 7: 1,     // 亥卯未 → 丑
};

/** 小限所在宫支；虚岁 < 1 返回 null */
export function xiaoXianBranch(chart: ZiweiChart, year: number): number | null {
  const age = nominalAge(chart, year);
  if (age < 1) return null;
  const start = XIAOXIAN_START[chart.lunarInfo.yearBranch];
  const step = chart.birthInfo.gender === 'male' ? age - 1 : -(age - 1);
  return mod12(start + step);
}

/** 生月（闰月且生日 > 15 按下月，与 iztro 一致） */
function birthMonthForFlow(chart: ZiweiChart): number {
  const { lunarMonth, lunarDay, isLeapMonth } = chart.lunarInfo;
  return Math.abs(lunarMonth) + (isLeapMonth && lunarDay > 15 ? 1 : 0);
}

export function liuNianBranch(year: number): number {
  return mod12(year - 4);
}

export function liuYueBranch(chart: ZiweiChart, m: FlowMoment): number {
  const month = m.month + (m.leap && m.day > 15 ? 1 : 0);
  return mod12(liuNianBranch(m.year) - birthMonthForFlow(chart) + chart.birthInfo.hour + month);
}

export function liuRiBranch(chart: ZiweiChart, m: FlowMoment): number {
  return mod12(liuYueBranch(chart, m) + m.day - 1);
}

export function liuShiBranch(chart: ZiweiChart, m: FlowMoment): number {
  return mod12(liuRiBranch(chart, m) + m.hour);
}

// ─── 运限层 ───────────────────────────────────────────────────

/** 各宫运限简称，下标 = 自该层命宫起逆数的步数 */
const SHORT_PALACE = ['命', '兄', '夫', '子', '财', '疾', '迁', '友', '官', '田', '福', '父'];
// 与本命盘宫名一致（iztro 叫「仆役」）
const FULL_PALACE = ['命宫', '兄弟宫', '夫妻宫', '子女宫', '财帛宫', '疾厄宫', '迁移宫', '仆役宫', '官禄宫', '田宅宫', '福德宫', '父母宫'];

export const VIEW_TAG: Record<Exclude<YunxianView, 'mingpan'>, string> = {
  daxian: '限', xiaoxian: '小', liunian: '年', liuyue: '月', liuri: '日', liushi: '时',
};

/** 各层命宫全称（说明行、中央信息用；宫格角标仍用简称） */
export const VIEW_MING_LABEL: Record<Exclude<YunxianView, 'mingpan'>, string> = {
  daxian: '大限命宫', xiaoxian: '小限命宫', liunian: '流年命宫', liuyue: '流月命宫', liuri: '流日命宫', liushi: '流时命宫',
};

export interface FlowLayer {
  view: Exclude<YunxianView, 'mingpan'>;
  /** 四化小章与宫名前缀：限/小/年/月/日/时 */
  tag: string;
  /** 该层命宫地支；排不出（如出生前）为 null */
  mingBranch: number | null;
  stemIndex: number | null;
  /** 星名 → 该层四化 */
  overlay: Record<string, SiHua>;
  /** 例：「2026 年冬月初八」「大限 32–41 岁」 */
  title: string;
}

/** 某宫在该层的运限宫名简称（如「月财」）；无命宫时为空 */
export function flowPalaceShort(layer: FlowLayer, branch: number): string {
  if (layer.mingBranch === null) return '';
  return `${layer.tag}${SHORT_PALACE[mod12(layer.mingBranch - branch)]}`;
}

export function flowPalaceFull(mingBranch: number, branch: number): string {
  return FULL_PALACE[mod12(mingBranch - branch)];
}

function stemOfBranch(chart: ZiweiChart, branch: number | null): number | null {
  if (branch === null) return null;
  return chart.palaces.find((p) => p.branch === branch)?.stem ?? null;
}

export function momentTitle(view: YunxianView, m: FlowMoment): string {
  const y = `${m.year} 年`;
  if (view === 'liuyue') return `${y}${lunarMonthName(m.month, m.leap)}`;
  if (view === 'liuri') return `${y}${lunarMonthName(m.month, m.leap)}${lunarDayName(m.day)}`;
  if (view === 'liushi') return `${y}${lunarMonthName(m.month, m.leap)}${lunarDayName(m.day)}${hourName(m.hour)}`;
  return y;
}

export function flowLayer(chart: ZiweiChart, view: YunxianView, m: FlowMoment): FlowLayer | null {
  if (view === 'mingpan') return null;
  const tag = VIEW_TAG[view];
  const pack = (mingBranch: number | null, stemIndex: number | null, title: string): FlowLayer => ({
    view, tag, mingBranch, stemIndex, title,
    overlay: stemIndex === null ? {} : buildStarSiHuaMap(stemIndex),
  });

  if (view === 'daxian') {
    let idx = getDaXianIndexForYear(chart, m.year);
    if (idx < 0 && isChildhoodYear(chart, m.year)) idx = CHILDHOOD_DAXIAN_INDEX;
    if (idx === CHILDHOOD_DAXIAN_INDEX) {
      const p = getChildhoodDaXianPalace(chart, m.year);
      return pack(p?.branch ?? null, p?.stem ?? null, `童限（虚岁 ${nominalAge(chart, m.year)}）`);
    }
    const dx = chart.daXians[idx];
    if (!dx) return pack(null, null, `${m.year} 年不在大限范围内`);
    const s = getDaXianSiHua(chart, idx, m.year);
    return pack(dx.palaceBranch, s?.stemIndex ?? null, `大限 ${dx.startAge}–${dx.endAge} 岁`);
  }
  if (view === 'xiaoxian') {
    const b = xiaoXianBranch(chart, m.year);
    return pack(b, stemOfBranch(chart, b), `${m.year} 年 · 虚岁 ${nominalAge(chart, m.year)}`);
  }
  if (view === 'liunian') {
    const stem = ((m.year - 4) % 10 + 10) % 10;
    return pack(liuNianBranch(m.year), stem, momentTitle(view, m));
  }
  const yearStem = ((m.year - 4) % 10 + 10) % 10;
  if (view === 'liuyue') {
    const s = getLiuYueSiHua(yearStem, m.month, {
      isLeapMonth: m.leap, liuriDay: m.day, nextYearStem: (yearStem + 1) % 10,
    });
    return pack(liuYueBranch(chart, m), s.stemIndex, momentTitle(view, m));
  }
  const day = getLiuRiSiHua(m.year, m.month, m.day, m.leap);
  if (view === 'liuri') return pack(liuRiBranch(chart, m), day?.stemIndex ?? null, momentTitle(view, m));
  const hour = day ? getLiuShiSiHua(day.stemIndex, m.hour) : null;
  return pack(liuShiBranch(chart, m), hour?.stemIndex ?? null, momentTitle(view, m));
}

export function stemName(stemIndex: number | null): string {
  return stemIndex === null ? '' : STEMS[stemIndex] ?? '';
}
