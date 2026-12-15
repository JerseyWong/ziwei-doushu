import { searchClassics } from "@/lib/classics";
import { TIANJI_ENTRIES, type TianjiEntry } from "./entries.generated";

const MAX_QUOTES = 12;
const MAX_CLASSICS = 6;
const MAX_CLASSIC_CHARS = 300;

/** entries.jsonl 的 part 是 B 站分 P 号：P3 = 第 2 讲上半，P48 = 第 24 讲下半。 */
function lectureOf(part: number): string {
  return `${Math.ceil(part / 2)}${part % 2 === 1 ? "上" : "下"}`;
}

function count(text: string, kw: string): number {
  let n = 0;
  for (let i = text.indexOf(kw); i >= 0; i = text.indexOf(kw, i + kw.length)) n++;
  return n;
}

function normalize(keywords: string[]): string[] {
  return [...new Set(keywords.map((k) => k.trim()).filter((k) => k.length > 0))];
}

/**
 * 打分：命中的不同关键词数优先（×100），其次原话里的出现次数（×2），再次小标题命中（×1）；
 * 同分按原始顺序。纯函数、无随机，同输入结果稳定。
 */
function scoreEntry(e: TianjiEntry, kws: string[]): number {
  let distinct = 0;
  let hits = 0;
  for (const k of kws) {
    const inQuote = count(e.quote, k);
    const inHead = count(`${e.h2} ${e.h3}`, k);
    if (inQuote + inHead > 0) distinct++;
    hits += inQuote * 2 + inHead;
  }
  return distinct * 100 + hits;
}

/**
 * 按关键词（星曜名、宫名、四化、格局名等）检索倪师原话与古籍段落。
 * 原话 ≤ 12 条，每条带「《天纪》讲次 时间点」出处；古籍 ≤ 6 段。
 */
export function pickQuotes(keywords: string[]): { quotes: string[]; classics: string[] } {
  const kws = normalize(keywords);
  if (kws.length === 0) return { quotes: [], classics: [] };

  const quotes = TIANJI_ENTRIES.map((e, i) => ({ e, i, s: scoreEntry(e, kws) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, MAX_QUOTES)
    .map(({ e }) => `「${e.quote}」（《天纪》${lectureOf(e.part)} ${e.t_hms}）`);

  // 古籍：逐个关键词子串检索，合并去重后按命中的不同关键词数排序，同分按首次检索到的顺序
  const seen = new Map<string, { order: number; text: string; label: string }>();
  for (const k of kws)
    for (const h of searchClassics(k, 200))
      if (!seen.has(h.paragraphId))
        seen.set(h.paragraphId, { order: seen.size, text: h.text, label: `《${h.bookTitle}·${h.chapterTitle}》` });
  const classics = [...seen.values()]
    .map((x) => ({ ...x, s: kws.filter((k) => x.text.includes(k)).length }))
    .sort((a, b) => b.s - a.s || a.order - b.order)
    .slice(0, MAX_CLASSICS)
    .map((x) => {
      const t = x.text.length > MAX_CLASSIC_CHARS ? `${x.text.slice(0, MAX_CLASSIC_CHARS)}…` : x.text;
      return `${x.label}${t}`;
    });

  return { quotes, classics };
}
