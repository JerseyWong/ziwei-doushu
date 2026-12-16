import { describe, expect, test } from "vitest";
import type { BirthFormState } from "@/components/BirthForm";
import { generateChart } from "@/lib/ziwei/algorithm";
import { shiftClock } from "@/lib/ziwei/clock-adjust";
import { BRANCHES } from "@/lib/ziwei/constants";
import { isChinaDST } from "@/lib/ziwei/dst-cn";
import { formToBirthInfo } from "@/lib/ziwei/share";
import type { ZiweiChart } from "@/lib/ziwei/types";

// 排盘快照：出生信息一律按前端路径 formToBirthInfo（真太阳时、晚子时换日）生成，再用默认流派 generateChart。
// 引擎任何改动导致下面任一张盘的命身宫、五行局、主星落宫或四化变了，快照就会失败。

function form(p: Partial<BirthFormState>): BirthFormState {
  return {
    name: "", year: "1990", month: "1", day: "1", clockHour: "12", clockMinute: "0", unknownTime: false,
    province: "", city: "", longitude: 120, gender: "male", ...p,
  };
}

const BEIJING = { province: "北京市", city: "北京", longitude: 116.4 };
const SHANGHAI = { province: "上海市", city: "上海", longitude: 121.47 };
const KASHGAR = { province: "新疆维吾尔自治区", city: "喀什", longitude: 75.9 };
const NEW_YORK = { province: "海外", city: "纽约", longitude: -74 };
const SYDNEY = { province: "海外", city: "悉尼", longitude: 151 };

/** 夏令时钟表读数 → 标准时间（中国大陆 1986–1991 夏季减 60 分钟），走 clock-adjust 的同一换算。 */
function dstToStandard(f: BirthFormState): BirthFormState {
  const t = shiftClock({ clockHour: f.clockHour, clockMinute: f.clockMinute }, -60);
  if (!t) throw new Error("夏令时样本平移后跨日");
  return { ...f, ...t };
}

const dstA = form({ year: "1986", month: "5", day: "20", clockHour: "8", clockMinute: "30", ...BEIJING });
const dstB = form({ year: "1988", month: "7", day: "20", clockHour: "0", clockMinute: "40", ...BEIJING });
const dstC = form({ year: "1991", month: "9", day: "1", clockHour: "13", clockMinute: "10", ...SHANGHAI, gender: "female" });

const samples: Array<[string, BirthFormState]> = [
  // 闰月（默认口径 split：闰月 1–15 归本月、16 起归下月）
  ["1990 闰五月初一", form({ year: "1990", month: "6", day: "23", clockHour: "10" })],
  ["1990 闰五月十五", form({ year: "1990", month: "7", day: "7", clockHour: "6", gender: "female" })],
  ["1990 闰五月十六", form({ year: "1990", month: "7", day: "8", clockHour: "6", gender: "female" })],
  ["1990 闰五月廿九", form({ year: "1990", month: "7", day: "21", clockHour: "20", ...BEIJING })],
  ["2023 闰二月初一", form({ year: "2023", month: "3", day: "22", clockHour: "9" })],
  ["2023 闰二月十五", form({ year: "2023", month: "4", day: "5", clockHour: "15", gender: "female" })],
  ["2023 闰二月十六", form({ year: "2023", month: "4", day: "6", clockHour: "15", gender: "female" })],
  ["2023 闰二月廿九", form({ year: "2023", month: "4", day: "19", clockHour: "2", ...SHANGHAI })],
  // 晚子时 23:00–23:59（不填地点 = 不做经度修正；北京经度修正后 23:00 仍在亥时）
  ["不填地点 23:00 晚子时换日", form({ year: "1995", month: "3", day: "10", clockHour: "23", clockMinute: "0" })],
  ["不填地点 23:59 晚子时换日", form({ year: "1995", month: "3", day: "10", clockHour: "23", clockMinute: "59", gender: "female" })],
  ["不填地点 22:59 亥时不换日", form({ year: "1995", month: "3", day: "10", clockHour: "22", clockMinute: "59" })],
  ["北京 23:30 晚子时换日", form({ year: "1995", month: "3", day: "10", clockHour: "23", clockMinute: "30", ...BEIJING })],
  ["北京 23:05 真太阳时仍在亥时", form({ year: "2008", month: "12", day: "31", clockHour: "23", clockMinute: "5", ...BEIJING })],
  ["上海 23:40 年末晚子时跨年", form({ year: "1999", month: "12", day: "31", clockHour: "23", clockMinute: "40", ...SHANGHAI, gender: "female" })],
  // 立春与节气交界日
  ["2004 立春当天凌晨（立春 19:56 之前）", form({ year: "2004", month: "2", day: "4", clockHour: "2", clockMinute: "40" })],
  ["2004 立春当天晚上（立春之后）", form({ year: "2004", month: "2", day: "4", clockHour: "21", clockMinute: "0" })],
  ["1999 立春已过春节未到", form({ year: "1999", month: "2", day: "11", clockHour: "12", ...BEIJING })],
  ["1999 春节当天", form({ year: "1999", month: "2", day: "16", clockHour: "12", ...BEIJING })],
  ["2020 小暑交界日", form({ year: "2020", month: "7", day: "6", clockHour: "23", clockMinute: "20", gender: "female" })],
  ["1984 冬至交界日", form({ year: "1984", month: "12", day: "21", clockHour: "18", ...SHANGHAI })],
  // 1986–1991 夏令时：当年钟表读数原样排，以及换成标准时间后排
  ["1986 夏令时 钟表读数", dstA],
  ["1986 夏令时 换标准时间", dstToStandard(dstA)],
  ["1988 夏令时 00:40 钟表读数", dstB],
  ["1991 夏令时 钟表读数", dstC],
  ["1991 夏令时 换标准时间", dstToStandard(dstC)],
  // 海外与远离 120° 的经度
  ["纽约 -74° 早上", form({ year: "1985", month: "10", day: "15", clockHour: "8", clockMinute: "0", ...NEW_YORK })],
  ["纽约 -74° 晚上", form({ year: "2001", month: "3", day: "3", clockHour: "21", clockMinute: "30", ...NEW_YORK, gender: "female" })],
  ["悉尼 151° 23:10", form({ year: "1993", month: "8", day: "8", clockHour: "23", clockMinute: "10", ...SYDNEY })],
  ["悉尼 151° 下午", form({ year: "2010", month: "1", day: "25", clockHour: "14", clockMinute: "0", ...SYDNEY, gender: "female" })],
  ["喀什 75.9° 凌晨跨回前一日", form({ year: "2000", month: "6", day: "15", clockHour: "0", clockMinute: "30", ...KASHGAR, gender: "female" })],
  // 时辰不详
  ["时辰不详", form({ year: "1975", month: "11", day: "8", unknownTime: true })],
];

function snapshotView(c: ZiweiChart) {
  return {
    命宫支: BRANCHES[c.mingGongBranch],
    身宫支: BRANCHES[c.shenGongBranch],
    五行局: c.wuxingJuName,
    宫位: [...c.palaces]
      .sort((a, b) => a.branch - b.branch)
      .map((p) => ({
        支: BRANCHES[p.branch],
        name: p.name,
        majors: p.stars.filter((s) => s.type === "major").map((s) => s.name),
        siHua: p.stars.filter((s) => s.siHua).map((s) => `${s.name}化${s.siHua}`),
      })),
  };
}

describe("排盘快照（前端路径 formToBirthInfo → generateChart）", () => {
  test("样本数约 30 个，且标签不重复", () => {
    expect(samples.length).toBeGreaterThanOrEqual(30);
    expect(new Set(samples.map(([l]) => l)).size).toBe(samples.length);
  });

  test("夏令时样本确实落在中国夏令时期间", () => {
    for (const f of [dstA, dstB, dstC]) {
      expect(isChinaDST(Number(f.year), Number(f.month), Number(f.day))).toBe(true);
    }
  });

  test("闰月与晚子时样本确实触发对应口径", () => {
    // 闰月样本：1990-06-23 是闰五月初一，2023-03-22 是闰二月初一
    const leap1990 = generateChart(formToBirthInfo(samples[0][1]));
    const leap2023 = generateChart(formToBirthInfo(samples[4][1]));
    expect([leap1990.lunarInfo.lunarMonth, leap1990.lunarInfo.lunarDay]).toEqual([5, 1]);
    expect([leap2023.lunarInfo.lunarMonth, leap2023.lunarInfo.lunarDay]).toEqual([2, 1]);
    // 闰月十六起按下月
    expect(generateChart(formToBirthInfo(samples[2][1])).lunarInfo.lunarMonth).toBe(6);
    expect(generateChart(formToBirthInfo(samples[6][1])).lunarInfo.lunarMonth).toBe(3);
    // 晚子时换到次日、时辰支为子
    const late = formToBirthInfo(samples[8][1]);
    expect([late.month, late.day, late.hour]).toEqual([3, 11, 0]);
    const notLate = formToBirthInfo(samples[10][1]);
    expect([notLate.month, notLate.day, notLate.hour]).toEqual([3, 10, 11]);
  });

  for (const [label, f] of samples) {
    test(label, () => {
      expect(snapshotView(generateChart(formToBirthInfo(f)))).toMatchSnapshot();
    });
  }
});
