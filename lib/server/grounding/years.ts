import { yearsInText } from "@/lib/ziwei/timeRefs";
import type { YunxianView } from "@/lib/ziwei/yunxian-context";

export { yearsInText };

/** 每次最多补几个年份（每年约 3000 字材料） */
export const MAX_EXTRA_YEARS = 2;
/** 往回看几条用户提问（追问「数据补全了吗」时沿用上一问的年份） */
const LOOKBACK_USER_MESSAGES = 3;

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
