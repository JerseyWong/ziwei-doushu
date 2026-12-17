import { BRANCHES, SHICHEN, STEMS } from "@/lib/ziwei/constants";
import { detectPatterns, getMingGongSummary } from "@/lib/ziwei/patterns";
import { buildAllSelfSihua, getDaXianSiHua, getLiuNianSiHua } from "@/lib/ziwei/sihua";
import type { Palace, SiHua, Star, ZiweiChart } from "@/lib/ziwei/types";
import {
  flowLayer,
  flowPalaceFull,
  hourName,
  lunarDayName,
  lunarMonthName,
  monthsOfYear,
  nominalAge,
  VIEW_MING_LABEL,
  type FlowLayer,
  type FlowMoment,
} from "@/lib/ziwei/flow";
import {
  CHILDHOOD_DAXIAN_INDEX,
  getChildhoodYears,
  getDaXianIndexForYear,
  getDaXianYears,
  isChildhoodYear,
  type YunxianView,
} from "@/lib/ziwei/yunxian-context";

const VIEW_LABEL: Record<YunxianView, string> = {
  mingpan: "本命盘",
  daxian: "大限",
  liunian: "流年",
  xiaoxian: "小限",
  liuyue: "流月",
  liuri: "流日",
  liushi: "流时",
};

const LEAP_LABEL: Record<string, string> = {
  split: "闰月分半（月中分界）",
  "next-month": "闰月归下月",
  "prev-month": "闰月归本月",
  "origin-month": "闰月按原月",
};

const SIHUA_ORDER: SiHua[] = ["禄", "权", "科", "忌"];

/** 宫名统一带「宫」字（引擎里只有命宫带）。 */
export function palaceLabel(name: string): string {
  return name.endsWith("宫") ? name : `${name}宫`;
}

function starText(s: Star): string {
  return `${s.name}${s.brightnessRaw ? `（${s.brightnessRaw}）` : ""}${s.siHua ? `〔化${s.siHua}〕` : ""}`;
}

function byBranch(chart: ZiweiChart, branch: number): Palace | undefined {
  return chart.palaces.find((p) => p.branch === branch);
}

function palaceOfStar(chart: ZiweiChart, star: string): Palace | undefined {
  return chart.palaces.find((p) => p.stars.some((s) => s.name === star));
}

function transformsText(t: Record<SiHua, string>, chart: ZiweiChart): string {
  return SIHUA_ORDER.map((h) => {
    const p = palaceOfStar(chart, t[h]);
    return `${t[h]}化${h}${p ? `（入${palaceLabel(p.name)}）` : ""}`;
  }).join("、");
}

function birthLines(chart: ZiweiChart): string[] {
  const b = chart.birthInfo as ZiweiChart["birthInfo"] & { leapMonthPolicy?: string };
  const l = chart.lunarInfo;
  const ming = byBranch(chart, chart.mingGongBranch);
  const shen = byBranch(chart, chart.shenGongBranch);
  const pillars = l.fourPillars ? l.fourPillars.join(" ") : "";
  const lines = [
    `出生（排盘用，已按真太阳时与晚子时换日）：公历 ${b.year} 年 ${b.month} 月 ${b.day} 日 ${SHICHEN[b.hour]?.name ?? ""}，${
      b.gender === "male" ? "男" : "女"
    }${chart.yinYangGender ? `（${chart.yinYangGender}）` : ""}`,
    `农历：${l.lunarYear} 年 ${l.isLeapMonth ? "闰" : ""}${Math.abs(l.lunarMonth)} 月 ${l.lunarDay} 日${
      b.leapMonthPolicy ? `；闰月口径：${LEAP_LABEL[b.leapMonthPolicy] ?? b.leapMonthPolicy}` : ""
    }`,
  ];
  if (pillars) lines.push(`四柱：${pillars}`);
  lines.push(`五行局：${chart.wuxingJuName}`);
  lines.push(`命主：${chart.mingZhu ?? "—"}；身主：${chart.shenZhu ?? "—"}`);
  lines.push(
    `命宫在${BRANCHES[chart.mingGongBranch]}${ming ? `（${STEMS[ming.stem]}${BRANCHES[ming.branch]}）` : ""}；身宫在${
      BRANCHES[chart.shenGongBranch]
    }${shen ? `（与${palaceLabel(shen.name)}同宫）` : ""}`,
  );
  return lines;
}

function palaceLines(chart: ZiweiChart): string[] {
  const selfMap = buildAllSelfSihua(chart);
  // 从命宫起按十二宫顺序（地支逆行）列出
  const ordered = Array.from({ length: 12 }, (_, i) => byBranch(chart, (chart.mingGongBranch - i + 12) % 12)).filter(
    (p): p is Palace => !!p,
  );
  return ordered.map((p) => {
    const group = (t: Star["type"]) => p.stars.filter((s) => s.type === t).map(starText).join("、");
    const parts: string[] = [];
    const major = group("major");
    parts.push(`主星：${major || "无（空宫）"}`);
    const lucky = group("lucky");
    if (lucky) parts.push(`吉星：${lucky}`);
    const sha = group("sha");
    if (sha) parts.push(`煞星：${sha}`);
    const minor = group("minor");
    if (minor) parts.push(`杂曜：${minor}`);
    const self = selfMap[p.branch];
    if (self?.length) parts.push(`宫干自化：${self.map((x) => `${x.starName}自化${x.siHua}`).join("、")}`);
    if (p.isEmpty) {
      const opp = byBranch(chart, (p.branch + 6) % 12);
      const borrowed = opp?.stars.filter((s) => s.type === "major").map((s) => s.name) ?? [];
      if (opp && borrowed.length) parts.push(`借对宫${palaceLabel(opp.name)}主星：${borrowed.join("、")}`);
    }
    if (p.daXianAge) parts.push(`大限 ${p.daXianAge[0]}–${p.daXianAge[1]} 岁`);
    const shenTag = p.branch === chart.shenGongBranch ? "，身宫所在" : "";
    return `- ${palaceLabel(p.name)}（${STEMS[p.stem]}${BRANCHES[p.branch]}${shenTag}）：${parts.join("；")}`;
  });
}

function natalSihuaLine(chart: ZiweiChart): string {
  const items: string[] = [];
  for (const h of SIHUA_ORDER)
    for (const p of chart.palaces)
      for (const s of p.stars) if (s.siHua === h) items.push(`${s.name}化${h}（在${palaceLabel(p.name)}）`);
  return `生年四化（${STEMS[chart.lunarInfo.yearStem]}年干）：${items.join("、") || "无"}`;
}

function yunxianLines(chart: ZiweiChart, view: YunxianView, year: number): string[] {
  const lines: string[] = [`用户当前查看：${VIEW_LABEL[view] ?? view}；流年 ${year} 年`];
  const age = year - chart.lunarInfo.lunarYear + 1;
  let dxIndex = getDaXianIndexForYear(chart, year);
  if (dxIndex < 0 && isChildhoodYear(chart, year)) dxIndex = CHILDHOOD_DAXIAN_INDEX;
  const dxSihua = dxIndex === -1 ? null : getDaXianSiHua(chart, dxIndex, year);
  if (dxIndex >= 0) {
    const dx = chart.daXians[dxIndex];
    lines.push(
      `${year} 年所属大限：${palaceLabel(dx.palaceName)}（${BRANCHES[dx.palaceBranch]}），${dx.startAge}–${dx.endAge} 岁（虚岁 ${age}）`,
    );
  } else if (dxIndex === CHILDHOOD_DAXIAN_INDEX) {
    lines.push(`${year} 年虚岁 ${age}，尚在童限（第一大限之前）`);
  } else {
    lines.push(`${year} 年虚岁 ${age}，不在已排大限范围内`);
  }
  if (dxSihua) lines.push(`大限四化（${dxSihua.stemName}干）：${transformsText(dxSihua.transforms, chart)}`);
  const ln = getLiuNianSiHua(year);
  const lnBranch = (((year - 4) % 12) + 12) % 12;
  const lnMing = byBranch(chart, lnBranch);
  lines.push(
    `流年 ${year} 年（${ln.stemName}${BRANCHES[lnBranch]}）：流年命宫在${BRANCHES[lnBranch]}${
      lnMing ? `（本命${palaceLabel(lnMing.name)}）` : ""
    }`,
  );
  lines.push(`流年四化：${SIHUA_ORDER.map((h) => `${ln.transforms[h]}化${h}`).join("、")}`);
  lines.push(`流年四化落宫：${transformsText(ln.transforms, chart)}`);
  return lines;
}

type FlowView = Exclude<YunxianView, "mingpan">;

/** 选某档时一并给出的层：自身 + 上层（讲叠宫用） */
const LAYERS_FOR: Record<FlowView, FlowView[]> = {
  daxian: ["daxian"],
  xiaoxian: ["daxian", "liunian", "xiaoxian"],
  liunian: ["daxian", "liunian", "xiaoxian"],
  liuyue: ["daxian", "liunian", "liuyue"],
  liuri: ["daxian", "liunian", "liuyue", "liuri"],
  liushi: ["daxian", "liunian", "liuyue", "liuri", "liushi"],
};

const METHOD_LINE =
  "运限起法（本站排盘口径，与 iztro 一致）：大限按五行局起、阳男阴女顺行、阴男阳女逆行，每限十年；" +
  "小限按生年支三合起（申子辰戌、寅午戌辰、巳酉丑未、亥卯未丑），男顺女逆一岁一宫；流年命宫在流年地支宫；" +
  "流月以流年地支宫起正月，逆数到生月、再顺数到生时得正月所在宫（即流年斗君，倪师斗君法结果相同），之后每月顺行一宫，闰月十六日起按下月；" +
  "流日从当月流月宫起初一顺数；流时从当日流日宫起子时顺数。" +
  "四化：大限用大限宫干，小限用小限宫干，流年用年干，流月用月干（五虎遁），流日用日干，流时用时干（五鼠遁）。";

/** 星名 → 四化 的映射转成「X化禄（入A宫）、…」 */
function overlayText(layer: FlowLayer, chart: ZiweiChart): string {
  const t = Object.fromEntries(Object.entries(layer.overlay).map(([star, h]) => [h, star])) as Record<SiHua, string>;
  return transformsText(t, chart);
}

/** 紧凑写法「X禄入A、Y权入B…」，用于逐年/逐月/逐日/逐时总览 */
function overlayShort(layer: FlowLayer, chart: ZiweiChart): string {
  return SIHUA_ORDER.map((h) => {
    const star = Object.keys(layer.overlay).find((k) => layer.overlay[k] === h);
    if (!star) return "";
    const p = palaceOfStar(chart, star);
    return `${star}${h}${p ? `入${p.name.replace(/宫$/, "")}` : ""}`;
  }).filter(Boolean).join("、");
}

/** 某层的完整材料：命宫、十二宫对应、四化落宫 */
function layerBlock(chart: ZiweiChart, layer: FlowLayer): string[] {
  const label = VIEW_LABEL[layer.view];
  if (layer.mingBranch === null) return [`【${label}】${layer.title}：无此运限（尚未出生或超出已排大限范围）`];
  const ming = layer.mingBranch;
  const mapping = Array.from({ length: 12 }, (_, i) => {
    const b = (ming - i + 12) % 12;
    const p = byBranch(chart, b);
    return `${label}${flowPalaceFull(ming, b)}在${BRANCHES[b]}${p ? `（本命${palaceLabel(p.name)}）` : ""}`;
  });
  const lines = [`【${label}】${layer.title}：${mapping[0]}`, `${label}十二宫：${mapping.join("、")}`];
  if (layer.stemIndex !== null) lines.push(`${label}四化（${STEMS[layer.stemIndex]}干）：${overlayText(layer, chart)}`);
  return lines;
}

/** 总览一行：「<标签>：X命宫在子（本命财帛宫）；丙干四化 …」 */
function overviewRow(chart: ZiweiChart, rowLabel: string, layer: FlowLayer | null): string {
  if (!layer || layer.mingBranch === null) return `- ${rowLabel}：无此运限`;
  const p = byBranch(chart, layer.mingBranch);
  const stem = layer.stemIndex !== null ? `；${STEMS[layer.stemIndex]}干四化 ${overlayShort(layer, chart)}` : "";
  return `- ${rowLabel}：${VIEW_MING_LABEL[layer.view]}在${BRANCHES[layer.mingBranch]}${p ? `（本命${palaceLabel(p.name)}）` : ""}${stem}`;
}

const yearStemBranch = (y: number) => `${STEMS[((y - 4) % 10 + 10) % 10]}${BRANCHES[((y - 4) % 12 + 12) % 12]}`;

/** 下一层的逐项总览：大限→十年流年，流年→十二个月，流月→当月每日，流日→十二时辰 */
function overviewLines(chart: ZiweiChart, view: FlowView, m: FlowMoment): string[] {
  if (view === "daxian") {
    let idx = getDaXianIndexForYear(chart, m.year);
    if (idx < 0 && isChildhoodYear(chart, m.year)) idx = CHILDHOOD_DAXIAN_INDEX;
    const years = idx === CHILDHOOD_DAXIAN_INDEX ? getChildhoodYears(chart) : idx >= 0 ? getDaXianYears(chart, idx) : [];
    if (!years.length) return [];
    return [
      `本限逐年流年总览（共 ${years.length} 年）：`,
      ...years.map((y) => {
        const yl = flowLayer(chart, "liunian", { ...m, year: y });
        const xl = flowLayer(chart, "xiaoxian", { ...m, year: y });
        const xiao = xl?.mingBranch != null ? `；小限在${BRANCHES[xl.mingBranch]}` : "";
        return `${overviewRow(chart, `${y} 年（${yearStemBranch(y)}，虚岁 ${nominalAge(chart, y)}）`, yl)}${xiao}`;
      }),
    ];
  }
  if (view === "liunian" || view === "xiaoxian") {
    const months = monthsOfYear(m.year);
    return [
      `${m.year} 年逐月流月总览（共 ${months.length} 个月）：`,
      ...months.map((x) => {
        const label = `${lunarMonthName(x.month, x.leap)}${x.leap ? "（初一至十五；十六日起同下月）" : ""}`;
        return overviewRow(chart, label, flowLayer(chart, "liuyue", { ...m, month: x.month, leap: x.leap, day: 1 }));
      }),
    ];
  }
  if (view === "liuyue") {
    const info = monthsOfYear(m.year).find((x) => x.month === m.month && x.leap === m.leap);
    const days = info?.days ?? 30;
    return [
      `${m.year} 年${lunarMonthName(m.month, m.leap)}逐日流日总览（共 ${days} 天）：`,
      ...Array.from({ length: days }, (_, i) =>
        overviewRow(chart, lunarDayName(i + 1), flowLayer(chart, "liuri", { ...m, day: i + 1 })),
      ),
    ];
  }
  if (view === "liuri") {
    return [
      `${m.year} 年${lunarMonthName(m.month, m.leap)}${lunarDayName(m.day)}逐时流时总览：`,
      ...Array.from({ length: 12 }, (_, h) => overviewRow(chart, hourName(h), flowLayer(chart, "liushi", { ...m, hour: h }))),
    ];
  }
  return [];
}

/**
 * 运限材料：起法说明 + 所选档及其上层的十二宫与四化 + 下一层逐项总览。
 * 大限 / 小限 / 流年只需年份；流月及以下需带农历月日时，不带则只给到流年。
 */
function flowSections(chart: ZiweiChart, view: YunxianView, year: number, moment?: FlowMoment): string[] {
  if (view === "mingpan") return [];
  const needsMoment = view === "liuyue" || view === "liuri" || view === "liushi";
  if (needsMoment && !moment) return [];
  const m: FlowMoment = moment ? { ...moment, year } : { year, month: 1, leap: false, day: 1, hour: 0 };
  const lines = ["", "运限详情：", METHOD_LINE];
  for (const v of LAYERS_FOR[view]) {
    const layer = flowLayer(chart, v, m);
    if (layer) lines.push(...layerBlock(chart, layer));
  }
  lines.push(...overviewLines(chart, view, m));
  return lines;
}

/**
 * 提问里提到、但当前所选运限没有覆盖的年份：每年给出流年、小限（含大限）十二宫与四化，以及全年逐月流月总览。
 */
export function extraYearSections(chart: ZiweiChart, years: number[]): string {
  const out: string[] = [];
  for (const y of years) {
    const m: FlowMoment = { year: y, month: 1, leap: false, day: 1, hour: 0 };
    out.push(`〔${y} 年（${yearStemBranch(y)}）〕`);
    for (const v of LAYERS_FOR.liunian) {
      const layer = flowLayer(chart, v, m);
      if (layer) out.push(...layerBlock(chart, layer));
    }
    out.push(...overviewLines(chart, "liunian", m), "");
  }
  return out.join("\n").trimEnd();
}

/** 盘面事实：全部来自 generateChart 结果，不含任何解读。 */
export function chartFacts(chart: ZiweiChart, opts: { view: YunxianView; liunianYear: number; moment?: FlowMoment }): string {
  return [
    ...birthLines(chart),
    natalSihuaLine(chart),
    "十二宫：",
    ...palaceLines(chart),
    ...yunxianLines(chart, opts.view, opts.liunianYear),
    ...flowSections(chart, opts.view, opts.liunianYear, opts.moment),
  ].join("\n");
}

/** 命中的规则：格局识别与命宫概要。 */
export function chartRules(chart: ZiweiChart): string {
  const LEVEL: Record<string, string> = { excellent: "上格", good: "吉格", neutral: "中性", caution: "需留意" };
  const pats = detectPatterns(chart);
  const lines = pats.map((p) => {
    const parts = [`- ${p.name}（${LEVEL[p.level] ?? p.level}）：${p.description.replace(/[。；\s]+$/, "")}`];
    const c = p.conditions;
    if (c?.required?.length) parts.push(`成立条件：${c.required.join("、")}`);
    if (c?.bonus?.length) parts.push(`加分：${c.bonus.join("、")}`);
    if (c?.breaking?.length) parts.push(`破格：${c.breaking.join("、")}`);
    if (p.source) parts.push(`出处：${p.source}`);
    return parts.join("；");
  });
  const s = getMingGongSummary(chart);
  return [
    pats.length ? "识别出的格局：" : "识别出的格局：无",
    ...lines,
    `命宫概要：${s.stars.length ? s.stars.join("、") : "空宫"}，${s.nature}${s.keywords.length ? `，关键词：${s.keywords.join("、")}` : ""}`,
  ].join("\n");
}
