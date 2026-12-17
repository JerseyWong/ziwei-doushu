import { Lunar, Solar } from 'lunar-javascript';
import { lunarDayName, lunarMonthName, momentFromDate, normalizeMoment, stepMonth, type FlowMoment } from './flow';
import type { YunxianView } from './yunxian-context';

const RELATIVE_YEAR: Array<[RegExp, number]> = [
  [/大前年/, -3],
  [/前年/, -2],
  [/去年/, -1],
  [/今年/, 0],
  [/明年/, 1],
  [/大后年/, 3],
  [/后年/, 2],
];

/** 一段文字里提到的公历年份，按出现先后；「今年/明年/后年/去年/前年/大后年/大前年」按 currentYear 换算。 */
export function yearsInText(text: string, currentYear: number): number[] {
  const found: Array<[number, number]> = [];
  for (const m of text.matchAll(/(?<!\d)(19|20|21)\d{2}(?!\d)/g)) found.push([m.index ?? 0, Number(m[0])]);
  let rest = text;
  for (const [re, d] of RELATIVE_YEAR) {
    const g = new RegExp(re.source, 'g');
    for (const m of rest.matchAll(g)) found.push([m.index ?? 0, currentYear + d]);
    rest = rest.replace(g, (s) => '　'.repeat(s.length)); // 「大后年」不再被「后年」重复计
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, y]) => y);
}

/** 农历日 → 公历 {year, month, day}；查无此日返回 null */
export function solarOfLunar(year: number, month: number, leap: boolean, day: number): { year: number; month: number; day: number } | null {
  try {
    const s = Lunar.fromYmd(year, leap ? -month : month, day).getSolar();
    return { year: s.getYear(), month: s.getMonth(), day: s.getDay() };
  } catch {
    return null;
  }
}

/** 公历日期（可带时辰）→ 农历时刻；按正午换算，不受晚子时换日影响 */
export function momentFromSolar(year: number, month: number, day: number, hour = 6): FlowMoment {
  const l = Solar.fromYmd(year, month, day).getLunar();
  const m = l.getMonth();
  return { year: l.getYear(), month: Math.abs(m), leap: m < 0, day: l.getDay(), hour };
}

/** 流月及更细的层 */
const FINE = new Set<YunxianView>(['liuyue', 'liuri', 'liushi']);

export interface TimeTarget {
  view: YunxianView;
  moment: FlowMoment;
  /** 给用户看的说明，如「2027 流年」 */
  label: string;
}

const DAY_WORDS: Array<[RegExp, number]> = [[/今天|今日/, 0], [/明天|明日/, 1], [/后天/, 2]];

/**
 * 从提问里识别要看的时间，返回该切到的运限层与时刻；与当前所选相同或识别不到返回 null。
 * 只认得很明确的说法：今天/明天/后天 → 流日；本月/这个月/下个月 → 流月；
 * 公历年份或今年/明年等 → 流年；这十年/这步大限 → 大限。
 */
export function detectTimeTarget(
  text: string,
  current: { view: YunxianView; moment: FlowMoment },
  now: Date = new Date(),
): TimeTarget | null {
  const today = momentFromDate(now);
  const keepHour = (m: FlowMoment) => ({ ...m, hour: current.moment.hour });
  let t: TimeTarget | null = null;

  for (const [re, d] of DAY_WORDS) {
    if (!re.test(text)) continue;
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 12);
    const m = keepHour(momentFromDate(day));
    t = { view: 'liuri', moment: m, label: `${m.year} 年${lunarMonthName(m.month, m.leap)}${lunarDayName(m.day)}流日` };
    break;
  }
  if (!t && /下个月|下月/.test(text)) {
    const m = stepMonth({ ...today, day: 1 }, 1);
    t = { view: 'liuyue', moment: keepHour(m), label: `${m.year} 年${lunarMonthName(m.month, m.leap)}流月` };
  } else if (!t && (/本月/.test(text) || (/这个月|这月|当月/.test(text) && !FINE.has(current.view)))) {
    // 「这个月」在已选流月及更细时指盘上所选的月，不切
    t = { view: 'liuyue', moment: keepHour(today), label: `${today.year} 年${lunarMonthName(today.month, today.leap)}流月` };
  }
  if (!t) {
    const y = yearsInText(text, today.year).find((x) => x >= 1900 && x <= 2100);
    if (y !== undefined && y === current.moment.year && FINE.has(current.view)) {
      // 在流月/流日/流时下提到当年：问的是所选时段，不切到流年
    } else if (y !== undefined) {
      const m = normalizeMoment({ ...current.moment, year: y });
      t = { view: 'liunian', moment: m, label: `${y} 流年` };
    } else if (/这十年|这步大限|本大限|当前大限/.test(text)) {
      t = { view: 'daxian', moment: current.view === 'mingpan' ? keepHour(today) : current.moment, label: '当前大限' };
    }
  }
  if (!t) return null;
  if (sameTarget(t, current)) return null;
  return t;
}

function sameTarget(t: TimeTarget, c: { view: YunxianView; moment: FlowMoment }): boolean {
  const m = t.moment, n = c.moment;
  switch (t.view) {
    case 'liunian': return (c.view === 'liunian' || c.view === 'xiaoxian') && m.year === n.year;
    case 'liuyue': return c.view === 'liuyue' && m.year === n.year && m.month === n.month && m.leap === n.leap;
    case 'liuri': return (c.view === 'liuri' || c.view === 'liushi') && m.year === n.year && m.month === n.month && m.leap === n.leap && m.day === n.day;
    case 'daxian': return c.view === 'daxian';
    default: return false;
  }
}
