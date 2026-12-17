import type { Palace, ZiweiChart } from "@/lib/ziwei/types";
import { palaceLabel } from "./facts";

/** 回答里「某星在某宫」的说法与命盘不符。宫名用引擎的宫名（如「命宫」「仆役」）；actual 为空串表示该星不在本盘。 */
export type StarMismatch = { star: string; claimed: string; actual: string };

/** 只核对这些星：14 主星 + 六吉 + 六煞 + 禄存天马。 */
const CHECKED_STARS = [
  "紫微", "天机", "太阳", "武曲", "天同", "廉贞", "天府", "太阴", "贪狼", "巨门", "天相", "天梁", "七杀", "破军",
  "左辅", "右弼", "文昌", "文曲", "天魁", "天钺",
  "擎羊", "陀罗", "火星", "铃星", "地空", "地劫",
  "禄存", "天马",
];

const CLAUSE_SPLIT = /[，。；！？\n]/;
/** 宫名前紧挨着运限词时，说的是大限 / 流年等的宫，不按本命盘核对。 */
const YUNXIAN_PREFIX = /(大限|流年|流月|流日|流时|小限|童限)的?$/;
/** 星与宫之间出现否定或会照、拱、借对宫等关系词时，不是「星坐此宫」的说法。 */
// 按短语匹配，避免「会有」「非常」「无论」「借助」这类常见字把整句漏掉。
const NOT_SITTING =
  /不在|不是|不见|不坐|不入|不落|不居|不守|不临|没有|没在|并无|并非|并未|绝非|未见|未坐|未入|无(?!论)|对宫|三方|四正|三合|会照|会合|相会|来会|会到|照|拱|夹|冲照|相冲|冲到|飞入|飞化|借对宫|借星|借入|借来/;
/** 分句里出现假设、比喻、泛指或夹宫、三合说法时，整句不是在说本盘某星坐某宫。 */
const NOT_ASSERTION = /若|如果|假如|假设|像|如同|一类|之人|的人|三合|夹/;

type Mention = { start: number; end: number; name: string };

function findAll(text: string, word: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + word.length)) out.push(i);
  return out;
}

function palaceForms(chart: ZiweiChart): Array<[string, Palace]> {
  const forms: Array<[string, Palace]> = [];
  for (const p of chart.palaces) {
    forms.push([p.name.endsWith("宫") ? p.name : `${p.name}宫`, p]);
    if (p.name === "仆役") forms.push(["交友宫", p]);
  }
  return forms;
}

function sitsIn(chart: ZiweiChart, star: string, p: Palace): boolean {
  if (p.stars.some((s) => s.name === star)) return true;
  if (!p.isEmpty) return false;
  const opp = chart.palaces.find((x) => x.branch === (p.branch + 6) % 12);
  return !!opp?.stars.some((s) => s.name === star);
}

/**
 * 核对回答里「星—宫」说法：同一分句（不跨，。；！？换行）里同时出现「X宫」与星名时，
 * 若该星不在该宫（空宫时也不在借来的对宫），记一条。同一 (星, 宫) 只记一次，按首次出现排序。
 */
export function checkStars(answer: string, chart: ZiweiChart): StarMismatch[] {
  const forms = palaceForms(chart);
  const byName = new Map(chart.palaces.map((p) => [p.name, p]));
  const out: StarMismatch[] = [];
  const seen = new Set<string>();

  for (const clause of answer.split(CLAUSE_SPLIT)) {
    const palaces: Mention[] = [];
    for (const [form, p] of forms)
      for (const i of findAll(clause, form))
        if (!YUNXIAN_PREFIX.test(clause.slice(0, i))) palaces.push({ start: i, end: i + form.length, name: p.name });
    if (palaces.length === 0 || NOT_ASSERTION.test(clause)) continue;

    const stars: Mention[] = [];
    for (const s of CHECKED_STARS)
      for (const i of findAll(clause, s)) stars.push({ start: i, end: i + s.length, name: s });
    stars.sort((a, b) => a.start - b.start);

    for (const s of stars) {
      if (palaces.some((p) => sitsIn(chart, s.name, byName.get(p.name)!))) continue;
      // 取离这颗星最近的宫名（同距取靠前的）
      const dist = (p: Mention) => (p.end <= s.start ? s.start - p.end : p.start >= s.end ? p.start - s.end : 0);
      const near = [...palaces].sort((a, b) => dist(a) - dist(b) || a.start - b.start)[0];
      const between = clause.slice(Math.min(near.end, s.end), Math.max(near.start, s.start));
      if (NOT_SITTING.test(between)) continue;
      // 宫名与星之间隔着另一句四化（如「官禄宫自化忌与太阴化忌」），宫名属于前一句，不算此星坐该宫
      if (/化[禄权科忌]/.test(between)) continue;
      const key = `${s.name}|${near.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const actual = chart.palaces.find((p) => p.stars.some((x) => x.name === s.name))?.name ?? "";
      out.push({ star: s.name, claimed: near.name, actual });
    }
  }
  return out;
}

/** 回答末尾补的小字提醒；没有不符时返回空串。 */
export function starFootnote(items: StarMismatch[]): string {
  if (items.length === 0) return "";
  const lines = items.map((m) =>
    m.actual
      ? `上文说${m.star}在${palaceLabel(m.claimed)}，但你的命盘上${m.star}在${palaceLabel(m.actual)}，请以命盘为准`
      : `上文说${m.star}在${palaceLabel(m.claimed)}，但你的命盘上没有${m.star}，请以命盘为准`,
  );
  return `\n\n<small>注：${lines.join("；")}。</small>`;
}
