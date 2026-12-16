import { BRANCHES, SHICHEN, STEMS } from "@/lib/ziwei/constants";
import { detectPatterns, getMingGongSummary } from "@/lib/ziwei/patterns";
import { buildAllSelfSihua, getDaXianSiHua, getLiuNianSiHua } from "@/lib/ziwei/sihua";
import type { Palace, SiHua, Star, ZiweiChart } from "@/lib/ziwei/types";
import { flowLayer, flowPalaceFull, type FlowMoment } from "@/lib/ziwei/flow";
import {
  CHILDHOOD_DAXIAN_INDEX,
  getDaXianIndexForYear,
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

const FINE_VIEWS = new Set<YunxianView>(["xiaoxian", "liuyue", "liuri", "liushi"]);

/** 小限 / 流月 / 流日 / 流时：该层命宫、十二宫对应与四化落宫。流月及以下需带农历月日时。 */
function flowLines(chart: ZiweiChart, view: YunxianView, year: number, moment?: FlowMoment): string[] {
  if (!FINE_VIEWS.has(view)) return [];
  if (view !== "xiaoxian" && !moment) return [];
  const m = moment ? { ...moment, year } : { year, month: 1, leap: false, day: 1, hour: 0 };
  const layer = flowLayer(chart, view, m);
  if (!layer) return [];
  const label = VIEW_LABEL[view];
  if (layer.mingBranch === null) return [`${label}（${layer.title}）：尚未出生，无此运限`];
  const ming = layer.mingBranch;
  const mapping = Array.from({ length: 12 }, (_, i) => {
    const b = (ming - i + 12) % 12;
    const p = byBranch(chart, b);
    return `${label}${flowPalaceFull(ming, b)}在${BRANCHES[b]}${p ? `（本命${palaceLabel(p.name)}）` : ""}`;
  });
  const lines = [`${label}（${layer.title}）：${mapping[0]}`, `${label}十二宫：${mapping.join("、")}`];
  if (layer.stemIndex !== null) {
    const t = Object.fromEntries(Object.entries(layer.overlay).map(([star, h]) => [h, star])) as Record<SiHua, string>;
    lines.push(`${label}四化（${STEMS[layer.stemIndex]}干）：${transformsText(t, chart)}`);
  }
  return lines;
}

/** 盘面事实：全部来自 generateChart 结果，不含任何解读。 */
export function chartFacts(chart: ZiweiChart, opts: { view: YunxianView; liunianYear: number; moment?: FlowMoment }): string {
  return [
    ...birthLines(chart),
    natalSihuaLine(chart),
    "十二宫：",
    ...palaceLines(chart),
    ...yunxianLines(chart, opts.view, opts.liunianYear),
    ...flowLines(chart, opts.view, opts.liunianYear, opts.moment),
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
