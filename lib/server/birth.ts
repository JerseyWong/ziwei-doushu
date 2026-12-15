import { z } from "zod";
import { generateChart, type LunarMonthPolicy } from "@/lib/ziwei/algorithm";
import type { BirthInfo, ZiweiChart } from "@/lib/ziwei/types";

const LEAP_MONTH_POLICIES = ["split", "next-month", "prev-month", "origin-month"] as const satisfies readonly LunarMonthPolicy[];

/**
 * 接口收到的出生信息（即前端的 `chart.birthInfo`）。所有接口共用这一份校验。
 * 只保留排盘要用的字段；姓名、出生地、经度等多余字段一律丢弃，不进入服务器后续流程。
 */
export const birthInfoSchema = z
  .object({
    year: z.number().int().min(1900).max(2100),
    month: z.number().int().min(1).max(12),
    day: z.number().int().min(1).max(31),
    hour: z.number().int().min(0).max(11),
    gender: z.enum(["male", "female"]),
    leapMonthPolicy: z.enum(LEAP_MONTH_POLICIES).optional(),
  })
  .refine(
    (b) => {
      const d = new Date(Date.UTC(b.year, b.month - 1, b.day));
      return d.getUTCFullYear() === b.year && d.getUTCMonth() === b.month - 1 && d.getUTCDate() === b.day;
    },
    { message: "日期不存在" },
  );

export type ServerBirthInfo = z.infer<typeof birthInfoSchema>;

/**
 * 服务器重新起盘。前端已在 `formToBirthInfo` 里换算过真太阳时和晚子时换日，这里不再换算；
 * 闰月口径照前端盘写进 `birthInfo.leapMonthPolicy` 的实际口径排，保证与用户屏幕上的盘一致。
 */
export function chartFromBirthInfo(b: BirthInfo & { leapMonthPolicy?: LunarMonthPolicy }): ZiweiChart {
  return generateChart(b, { leapMonth: b.leapMonthPolicy });
}
