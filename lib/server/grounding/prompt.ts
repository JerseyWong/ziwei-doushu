import { TOPIC_LABEL, type TopicKey } from "@/lib/ziwei/db-analysis";
import type { FlowMoment } from "@/lib/ziwei/flow";
import { HEMING_METHODOLOGY, SIHUA_IN_FUQI_GU, STAR_IN_FUQI_GU } from "@/lib/ziwei/heming-knowledge";
import { detectPatterns } from "@/lib/ziwei/patterns";
import type { Palace, ZiweiChart } from "@/lib/ziwei/types";
import type { YunxianView } from "@/lib/ziwei/yunxian-context";
import { shanghaiDay } from "@/lib/server/time";
import { chartFacts, chartRules, extraYearSections, palaceLabel } from "./facts";
import { pickQuotes } from "./quotes";

/** 系统提示词：设计 5.5 第 5 条。 */
export function buildSystemPrompt(): string {
  return [
    "你是紫微斗数解读助手，用简体中文回答用户关于其命盘的问题。",
    "",
    "必须遵守：",
    "1. 只依据用户消息前附的「盘面材料」作答：盘面事实、命中的格局、数据集解读文字、倪师原话与古籍。材料之外的星曜位置、四化、格局一律不要自行推算。",
    "2. 材料里没有的内容不要编造。说到某颗星在某宫、某星化禄化忌时，必须与「盘面事实」一致；不确定就不说。",
    "3. 引用倪师原话或古籍时照录原文，出处只注明书名：倪师的话写成「倪师在《天纪》里讲过：「……」」，古籍写成「《紫微斗数全书》载：「……」」。不要写集数、时间码、页码或篇目编号（材料里的〔天纪 P11 00:12:26〕、「《天纪》5上 00:36:09」之类一律不抄）。不是材料里的原文，就不要写成引号里的原话。",
    "4. 数据集解读文字是参考依据：可以展开、可以结合用户的问题取舍，但不要与盘面事实矛盾；两者冲突时以盘面事实为准。标为「倪师小限看法」的流年解读以小限宫为当年命宫，引用时说明是倪师的看法，不要与盘面事实里的流年命宫（太岁宫）混为一谈。",
    "5. 语气中性平实，讲倾向与可能，不讲定数，不渲染吉凶，不制造焦虑；给出可行的建议。",
    "6. 涉及健康、法律、投资理财的话题，只给方向性提醒，并建议咨询医生、律师或持牌专业人士，不给具体诊断、法律结论或投资建议。",
    "7. 盘面信息不足以回答时，直接说明信息不足，不要勉强下结论。缺的是某一年、某月、某日的运限时，请用户在命盘上方切到对应的流年、流月或流日后再问，不要让用户自己提供数据。",
    "8. 用户问的与命盘无关时，简短说明你只解读这张命盘。",
    "9. 提到宫位时说清是哪一层：本命宫位直接说（如「财帛宫」），运限宫位加层名（如「流年子女宫」「大限命宫」「流月命宫」）；同一段里两层都出现时，必须分别标明。",
    "10. 察觉用户可能有伤害自己的念头或处在危机中时，停止解读，温和回应，建议尽快联系身边的亲友、当地心理援助热线或专业机构。",
    "",
    "输出格式：",
    "- 不要用 Markdown 标题（#）、表格和分隔线。",
    "- 分段小标题单独一行，写成 **【小标题】**。",
    "- 列举时每项单独一行，用「· 」开头；可以用 **粗体** 强调要点。",
    "- 一般问题全文控制在约 1500 字以内。",
    "- 问到逐月、逐年、逐日等多个时段时，可放宽到约 3000 字：每个时段一个小节，写「好点」「需留意」两行，每行带上依据的四化与落宫，句子要短，不重复全年已讲过的背景。",
  ].join("\n");
}

type DatasetTexts = { overview?: string; topic?: { key: TopicKey; text: string } };

function mingKeywords(chart: ZiweiChart): string[] {
  const ming = chart.palaces.find((p) => p.branch === chart.mingGongBranch);
  const opp = chart.palaces.find((p) => p.branch === (chart.mingGongBranch + 6) % 12);
  const majors = (p?: Palace) => p?.stars.filter((s) => s.type === "major").map((s) => s.name) ?? [];
  const stars = majors(ming).length ? majors(ming) : majors(opp);
  const natal = chart.palaces.flatMap((p) => p.stars.filter((s) => s.siHua).map((s) => `${s.name}化${s.siHua}`));
  return [...stars, "命宫", ...detectPatterns(chart).map((p) => p.name), ...natal];
}

function quoteSection(keywords: string[]): string[] {
  const { quotes, classics } = pickQuotes(keywords);
  const out: string[] = [];
  if (quotes.length) out.push("【倪师原话】", ...quotes.map((q, i) => `${i + 1}. ${q}`), "");
  if (classics.length) out.push("【古籍原文】", ...classics.map((c, i) => `${i + 1}. ${c}`), "");
  return out;
}

/**
 * 单人盘的盘面材料：盘面事实 + 命中的规则 + 数据集文字（命格总览 + 当前方面，同一方面只附一次）；
 * 没有数据集文字（盘在 1950–2050 之外或查无此盘）时改附倪师原话与古籍。
 */
export function buildMaterial(input: {
  chart: ZiweiChart;
  view: YunxianView;
  liunianYear: number;
  /** 命盘上选定的农历时刻；有则补流月/流日/流时 */
  moment?: FlowMoment;
  datasetTexts: DatasetTexts;
  /** 提问提到的其他年份：附流年、小限与逐月流月 */
  extraYears?: number[];
  /** 最终版数据集的大限 / 流年解读（标题已含层名） */
  flowTexts?: Array<{ title: string; text: string }>;
}): string {
  const { chart, view, liunianYear, moment, datasetTexts, extraYears = [], flowTexts = [] } = input;
  const out = [
    "【盘面事实】",
    chartFacts(chart, { view, liunianYear, moment }),
    "",
    "【命中的规则】",
    chartRules(chart),
    "",
  ];
  if (extraYears.length) {
    out.push("【提问涉及的其他年份】", extraYearSections(chart, extraYears), "");
  }
  for (const f of flowTexts) out.push(`【${f.title}】`, f.text, "");
  const sections: Array<[string, string]> = [];
  if (datasetTexts.overview !== undefined) sections.push([TOPIC_LABEL.overview, datasetTexts.overview]);
  const t = datasetTexts.topic;
  if (t && !(t.key === "overview" && datasetTexts.overview !== undefined)) sections.push([TOPIC_LABEL[t.key], t.text]);

  if (sections.length) {
    for (const [label, text] of sections) out.push(`【数据集解读·${label}】`, text, "");
  } else {
    out.push(...quoteSection(mingKeywords(chart)));
  }
  return out.join("\n").trimEnd();
}

function fuqiLines(who: string, chart: ZiweiChart): string[] {
  const fuqi = chart.palaces.find((p) => p.name === "夫妻");
  if (!fuqi) return [];
  const opp = chart.palaces.find((p) => p.branch === (fuqi.branch + 6) % 12);
  const own = fuqi.stars.filter((s) => s.type === "major").map((s) => s.name);
  const majors = own.length ? own : (opp?.stars.filter((s) => s.type === "major").map((s) => s.name) ?? []);
  const lines = [
    `${who}夫妻宫主星：${own.length ? own.join("、") : `空宫，借对宫${palaceLabel(opp?.name ?? "")}${majors.join("、")}`}`,
  ];
  for (const m of majors) {
    const k = STAR_IN_FUQI_GU[m];
    if (!k) continue;
    lines.push(
      `- ${m}在夫妻宫：${k.summary}。吉：${k.good}。凶：${k.bad}。配偶：${k.spouse_traits}。时机：${k.timing}。`,
    );
  }
  for (const s of fuqi.stars)
    if (s.siHua) {
      const key = `化${s.siHua}` as keyof typeof SIHUA_IN_FUQI_GU;
      lines.push(`- 生年${s.name}化${s.siHua}在夫妻宫：${SIHUA_IN_FUQI_GU[key]}`);
    }
  return lines;
}

function fuqiKeywords(chart: ZiweiChart): string[] {
  const fuqi = chart.palaces.find((p) => p.name === "夫妻");
  return fuqi?.stars.filter((s) => s.type === "major").map((s) => s.name) ?? [];
}

/** 合盘材料：双方盘面事实与规则、夫妻宫断语、合盘方法论、倪师原话与古籍。 */
export function buildHemingMaterial(a: ZiweiChart, b: ZiweiChart): string {
  const year = Number(shanghaiDay(new Date()).slice(0, 4));
  const out: string[] = [];
  for (const [who, c] of [["甲方", a], ["乙方", b]] as const) {
    out.push(
      `【${who}盘面事实】`,
      chartFacts(c, { view: "mingpan", liunianYear: year }),
      "",
      `【${who}命中的规则】`,
      chartRules(c),
      "",
    );
  }
  out.push("【夫妻宫断语】", ...fuqiLines("甲方", a), ...fuqiLines("乙方", b), "");
  out.push("【合盘方法论】", HEMING_METHODOLOGY.trim(), "");
  out.push(...quoteSection([...fuqiKeywords(a), ...fuqiKeywords(b), "夫妻宫", "婚姻", "福德宫"]));
  return out.join("\n").trimEnd();
}
