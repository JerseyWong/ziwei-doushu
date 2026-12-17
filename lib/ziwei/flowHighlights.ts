import { BRANCHES, STEMS } from './constants';
import {
  flowLayer,
  hourName,
  lunarDayName,
  lunarMonthName,
  monthsOfYear,
  normalizeMoment,
  VIEW_MING_LABEL,
  type FlowLayer,
  type FlowMoment,
} from './flow';
import type { Palace, ZiweiChart } from './types';
import {
  CHILDHOOD_DAXIAN_INDEX,
  getChildhoodYears,
  getDaXianIndexForYear,
  getDaXianYears,
  isChildhoodYear,
  type YunxianView,
} from './yunxian-context';

type Hua = '禄' | '权' | '科' | '忌';
const HUA_ORDER: Hua[] = ['禄', '权', '科', '忌'];

/** 本命宫位所主的方面（宫名去掉「宫」字为键） */
const DOMAIN: Record<string, string> = {
  命: '自身状态与整体运势',
  兄弟: '兄弟姐妹、合伙',
  夫妻: '感情婚姻',
  子女: '子女晚辈',
  财帛: '钱财收入',
  疾厄: '身体健康',
  迁移: '外出、在外发展',
  仆役: '朋友同事、人际',
  交友: '朋友同事、人际',
  官禄: '工作事业',
  田宅: '家宅房产',
  福德: '心情精神',
  父母: '长辈上司、文书',
};

/** 四化落入某方面时的倾向（中性措辞，只讲倾向） */
const HUA_TENDENCY: Record<Hua, string> = {
  禄: '较顺利，有进益的机会',
  权: '主导性强，责任与压力加重',
  科: '利名声、贵人与文书',
  忌: '易有阻碍或耗损，需多留意',
};

/** 每一层再往上要对照的层（叠宫用） */
const UPPER: Partial<Record<YunxianView, YunxianView[]>> = {
  liunian: ['daxian'],
  xiaoxian: ['daxian', 'liunian'],
  liuyue: ['liunian', 'daxian'],
  liuri: ['liuyue', 'liunian'],
  liushi: ['liuri', 'liuyue'],
};

const LAYER_NAME: Record<string, string> = {
  daxian: '大限', liunian: '流年', xiaoxian: '小限', liuyue: '流月', liuri: '流日', liushi: '流时',
};

export interface HighlightTransform {
  hua: Hua;
  star: string;
  /** 星所在的本命宫名（带「宫」），不在盘上为 null */
  palace: string | null;
  text: string;
}

export interface HighlightRow {
  label: string;
  view: YunxianView;
  moment: FlowMoment;
  /** 该项命宫落在本命哪宫 */
  ming: string;
  lu: string | null;
  ji: string | null;
  current: boolean;
}

export interface FlowHighlights {
  title: string;
  /** 本层命宫：「流年命宫在未（本命田宅宫，天相）」；无此运限为 null */
  ming: string | null;
  transforms: HighlightTransform[];
  overlaps: string[];
  rowsTitle: string;
  rows: HighlightRow[];
}

const fullName = (name: string) => (name.endsWith('宫') ? name : `${name}宫`);
const shortName = (name: string) => name.replace(/宫$/, '');
const domainOf = (name: string) => DOMAIN[shortName(name)] ?? shortName(name);

function palaceOfStar(chart: ZiweiChart, star: string): Palace | undefined {
  return chart.palaces.find(p => p.stars.some(s => s.name === star));
}

function huaPalace(chart: ZiweiChart, layer: FlowLayer | null, hua: Hua): Palace | undefined {
  if (!layer) return undefined;
  const star = Object.keys(layer.overlay).find(k => layer.overlay[k] === hua);
  return star ? palaceOfStar(chart, star) : undefined;
}

const ganzhi = (y: number) => `${STEMS[((y - 4) % 10 + 10) % 10]}${BRANCHES[((y - 4) % 12 + 12) % 12]}`;

function row(chart: ZiweiChart, label: string, view: YunxianView, m: FlowMoment, current: boolean): HighlightRow | null {
  const l = flowLayer(chart, view, m);
  if (!l || l.mingBranch === null) return null;
  const p = chart.palaces.find(x => x.branch === l.mingBranch);
  const lu = huaPalace(chart, l, '禄');
  const ji = huaPalace(chart, l, '忌');
  return {
    label, view, moment: m, current,
    ming: p ? shortName(p.name) : BRANCHES[l.mingBranch],
    lu: lu ? shortName(lu.name) : null,
    ji: ji ? shortName(ji.name) : null,
  };
}

/** 运限要点：本层命宫、四化落宫与倾向、叠宫提醒、下一层一览。纯由盘面计算，不含任何模型输出。 */
export function flowHighlights(chart: ZiweiChart, view: YunxianView, moment: FlowMoment): FlowHighlights | null {
  if (view === 'mingpan') return null;
  const layer = flowLayer(chart, view, moment);
  if (!layer) return null;
  const label = LAYER_NAME[view];

  let ming: string | null = null;
  const transforms: HighlightTransform[] = [];
  const overlaps: string[] = [];

  if (layer.mingBranch !== null) {
    const p = chart.palaces.find(x => x.branch === layer.mingBranch);
    const majors = p?.stars.filter(s => s.type === 'major').map(s => s.name) ?? [];
    ming = `${VIEW_MING_LABEL[layer.view]}在${BRANCHES[layer.mingBranch]}${p ? `（本命${fullName(p.name)}${majors.length ? `，${majors.join('、')}` : '，空宫'}）` : ''}`;

    for (const hua of HUA_ORDER) {
      const star = Object.keys(layer.overlay).find(k => layer.overlay[k] === hua);
      if (!star) continue;
      const pp = palaceOfStar(chart, star);
      transforms.push({
        hua, star,
        palace: pp ? fullName(pp.name) : null,
        text: pp ? `${domainOf(pp.name)}：${HUA_TENDENCY[hua]}` : '此星不在本盘',
      });
    }

    // 叠宫
    const natalMing = chart.palaces.find(x => x.branch === chart.mingGongBranch);
    if (layer.mingBranch === chart.mingGongBranch && natalMing) overlaps.push(`${label}命宫与本命命宫重叠：这段时间本人状态是重点`);
    const ji = huaPalace(chart, layer, '忌');
    const lu = huaPalace(chart, layer, '禄');
    const natalJi = chart.palaces.find(x => x.stars.some(s => s.siHua === '忌'));
    const natalLu = chart.palaces.find(x => x.stars.some(s => s.siHua === '禄'));
    if (ji && natalJi && ji.branch === natalJi.branch) overlaps.push(`忌叠忌：${label}化忌与生年化忌同在${fullName(ji.name)}，${domainOf(ji.name)}方面压力加重`);
    if (lu && natalLu && lu.branch === natalLu.branch) overlaps.push(`双禄：${label}化禄与生年化禄同在${fullName(lu.name)}，${domainOf(lu.name)}方面较有进益`);
    for (const up of UPPER[view] ?? []) {
      const u = flowLayer(chart, up, moment);
      if (!u || u.mingBranch === null) continue;
      const uJi = huaPalace(chart, u, '忌');
      const uLu = huaPalace(chart, u, '禄');
      if (ji && uJi && ji.branch === uJi.branch) overlaps.push(`忌叠忌：${label}化忌与${LAYER_NAME[up]}化忌同在${fullName(ji.name)}，${domainOf(ji.name)}方面需格外留意`);
      if (lu && uLu && lu.branch === uLu.branch) overlaps.push(`双禄：${label}化禄与${LAYER_NAME[up]}化禄同在${fullName(lu.name)}`);
      if (ji && uLu && ji.branch === uLu.branch) overlaps.push(`禄忌交会：${fullName(ji.name)}同见${LAYER_NAME[up]}化禄与${label}化忌，${domainOf(ji.name)}方面有得有失`);
      if (layer.mingBranch === u.mingBranch) overlaps.push(`${label}命宫与${LAYER_NAME[up]}命宫重叠`);
    }
  }

  const { rowsTitle, rows } = nextRows(chart, view, moment);
  return { title: layer.title, ming, transforms, overlaps: [...new Set(overlaps)], rowsTitle, rows };
}

function nextRows(chart: ZiweiChart, view: YunxianView, m: FlowMoment): { rowsTitle: string; rows: HighlightRow[] } {
  const keep = (r: HighlightRow | null): r is HighlightRow => r !== null;
  if (view === 'daxian') {
    let idx = getDaXianIndexForYear(chart, m.year);
    if (idx < 0 && isChildhoodYear(chart, m.year)) idx = CHILDHOOD_DAXIAN_INDEX;
    const years = idx === CHILDHOOD_DAXIAN_INDEX ? getChildhoodYears(chart) : idx >= 0 ? getDaXianYears(chart, idx) : [];
    return {
      rowsTitle: '本限逐年（点一行看该年流年）',
      rows: years.filter(y => y >= 1900 && y <= 2100)
        .map(y => row(chart, `${y} ${ganzhi(y)}`, 'liunian', normalizeMoment({ ...m, year: y }), y === m.year)).filter(keep),
    };
  }
  if (view === 'liunian' || view === 'xiaoxian') {
    return {
      rowsTitle: `${m.year} 年逐月（点一行看该月流月）`,
      rows: monthsOfYear(m.year)
        .map(x => row(chart, lunarMonthName(x.month, x.leap), 'liuyue', normalizeMoment({ ...m, month: x.month, leap: x.leap }), x.month === m.month && x.leap === m.leap))
        .filter(keep),
    };
  }
  if (view === 'liuyue') {
    const days = monthsOfYear(m.year).find(x => x.month === m.month && x.leap === m.leap)?.days ?? 30;
    return {
      rowsTitle: `${lunarMonthName(m.month, m.leap)}逐日（点一行看该日流日）`,
      rows: Array.from({ length: days }, (_, i) => row(chart, lunarDayName(i + 1), 'liuri', { ...m, day: i + 1 }, i + 1 === m.day)).filter(keep),
    };
  }
  return {
    rowsTitle: `${lunarDayName(m.day)}十二时辰（点一行看该时流时）`,
    rows: Array.from({ length: 12 }, (_, h) => row(chart, hourName(h), 'liushi', { ...m, hour: h }, view === 'liushi' && h === m.hour)).filter(keep),
  };
}
