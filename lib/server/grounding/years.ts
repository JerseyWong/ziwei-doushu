import type { YunxianView } from "@/lib/ziwei/yunxian-context";

/** 每次最多补几个年份（每年约 3000 字材料） */
export const MAX_EXTRA_YEARS = 2;
/** 往回看几条用户提问（追问「数据补全了吗」时沿用上一问的年份） */
const LOOKBACK_USER_MESSAGES = 3;

const RELATIVE: Array<[RegExp, number]> = [
  [/大前年/, -3],
  [/前年/, -2],
  [/去年/, -1],
  [/今年/, 0],
  [/明年/, 1],
  [/大后年/, 3],
  [/后年/, 2],
];

/** 一条提问里提到的公历年份，按出现先后；「今年/明年/后年/去年/前年」按北京时间的当前年换算。 */
export function yearsInText(text: string, currentYear: number): number[] {
  const found: Array<[number, number]> = [];
  for (const m of text.matchAll(/(?<!\d)(19|20|21)\d{2}(?!\d)/g)) found.push([m.index ?? 0, Number(m[0])]);
  let rest = text;
  for (const [re, d] of RELATIVE) {
    for (const m of rest.matchAll(new RegExp(re.source, "g"))) found.push([m.index ?? 0, currentYear + d]);
    rest = rest.replace(new RegExp(re.source, "g"), (s) => "　".repeat(s.length)); // 「大后年」不再被「后年」重复计
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, y]) => y);
}

/**
 * 需要额外附材料的年份：取最近几条用户提问里提到的年份（新提问优先），
 * 去掉本命盘之前或超出 120 岁的年份，以及当前所选运限已经详细覆盖的那一年。
 */
export function extraYearsFor(input: {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  currentYear: number;
  selectedYear: number;
  view: YunxianView;
  birthLunarYear: number;
}): number[] {
  const { messages, currentYear, selectedYear, view, birthLunarYear } = input;
  const covered = view !== "mingpan" && view !== "daxian" ? selectedYear : null;
  const out: number[] = [];
  const users = messages.filter((m) => m.role === "user").slice(-LOOKBACK_USER_MESSAGES).reverse();
  for (const m of users) {
    for (const y of yearsInText(m.content, currentYear)) {
      if (y < birthLunarYear || y > Math.min(2100, birthLunarYear + 120) || y === covered || out.includes(y)) continue;
      out.push(y);
      if (out.length >= MAX_EXTRA_YEARS) return out;
    }
  }
  return out;
}
