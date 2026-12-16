# 本站引擎与 iztro 默认算法的已知差异

对应测试：`tests/unit/iztroCross.test.ts`。

**发版前、升级 iztro 时跑 `npm run test:cross`。** 这项比对约 3 分钟，`npm run test:unit` 默认排除它（见 `package.json` 的 `test:unit` / `test:cross` 两条脚本）。

## 比对口径

- 样本：固定种子 `20261215`，mulberry32 生成 2,000 个出生信息；公历年 1900–2100（其中 1950 前 480 个、2050 后 489 个），月、日在真实存在的日期里均匀取，时辰支 0–11，男女各半。样本中闰月出生 55 个（闰月初一至十五 30 个，十六及以后 25 个）。
- iztro 一侧：`astro.bySolar('Y-M-D', hour, 性别, true, 'zh-CN')`，即 iztro 默认算法（`fixLeap=true`，安星 `algorithm='default'`）。
- 本站一侧：`generateChart(birthInfo)`，不传选项，即默认流派（`school-config.ts` 第 77 行 `DEFAULT_LEAP_MONTH = 'split'`，第 82–93 行 `SCHOOL_DEFAULT_CONFIG`）。
- 比较项：十四主星各自所在宫支；生年四化（「星名化X」及其所在宫支）。
- 放行规则：每条不一致先按 `KNOWN_CATEGORIES` 归类，归不进已登记类别的一律判失败。

## 结果（2026-12-16 实测）

**2,000 盘、十四主星宫支与生年四化逐项一致，差异类别数为 0。** `KNOWN_CATEGORIES` 因此为空，测试对任何不一致都会失败。

比对器本身的灵敏度由测试「比对器灵敏」兜底：1990-06-25（闰五月初三）卯时（时辰支 3）男命改用非默认口径 `next-month` 起盘时，比对器能报出差异；默认口径下同一盘为零差异。

## 为什么默认口径下没有差异（逐行说明）

本站引擎在默认配置下的主星与生年四化直接取自 iztro，引擎自己的流派改动都不碰这两项：

| 位置 | 改动 | 是否影响主星宫支 / 生年四化 |
|---|---|---|
| `lib/ziwei/algorithm.ts` 第 92–95 行 | 模块加载时 `astro.config({ yearDivide: 'normal', brightness })` | 否。`yearDivide: 'normal'` 与 iztro 出厂默认相同（`node_modules/iztro/lib/astro/astro.js` 第 27 行）；`brightness` 只改亮度文字。测试第一条断言全局配置的 `yearDivide/dayDivide/algorithm/mutagens` 仍是出厂值。 |
| `lib/ziwei/algorithm.ts` 第 480–481 行、第 486–500 行 | 闰月口径为 `split` 时直接调 `astro.bySolar(…, true, 'zh-CN')` | 否。与 iztro 默认调用参数完全相同；只有非默认口径（`next-month` / `prev-month` / `origin-month`）且生在闰月时才改走 `astro.byLunar`（第 486–496 行）。 |
| `lib/ziwei/algorithm.ts` 第 517–527 行 | 主星照搬 iztro `majorStars`，`siHua` 取 iztro `mutagen` | 否。只重算亮度（`schoolStarBrightness`）。 |
| `lib/ziwei/algorithm.ts` 第 529–539 行 | 辅星照搬 iztro `minorStars`（文昌、文曲、左辅、右弼的生年四化也随之照搬） | 否。 |
| `lib/ziwei/algorithm.ts` 第 581–583 行（`applySchoolKuiyue`，第 372–379 行） | 辛年天魁天钺对调 | 否。只移动天魁、天钺，二者既非主星也不带生年四化。 |
| `lib/ziwei/algorithm.ts` 第 650–653 行 | 截空/副截改名与换宫、年支大耗、副旬 | 否。只动杂曜。 |
| `lib/ziwei/school-config.ts` 第 84 行 `gengYearSihua: 'GYWYT'` | 庚年四化默认阳武阴同 | 否。与 iztro 内置庚年四化一致（第 18 行注释），且 `generateChart` 不读这一项。 |
| `lib/ziwei/school-config.ts` 第 91 行 `lateZishi: 'next-day'` | 晚子时换次日 | 否。换日在前端 `lib/ziwei/share.ts` 的 `formToBirthInfo` 里完成，`generateChart` 收到的已是换好的日期与 0–11 的时辰支；交叉比对两边吃的是同一份 `birthInfo`。 |

## 默认口径之外的已知差异（不在 2,000 盘比对范围内）

以下差异只在用户手动切换流派时出现，交叉比对只测默认口径，不放行也不登记为类别：

- 闰月口径 `next-month` / `prev-month` / `origin-month`：`lib/ziwei/algorithm.ts` 第 486–496 行改走 `astro.byLunar`，闰月生人的月份归属与 iztro 默认（月中分界）不同，命宫、五行局、主星都可能变（见「比对器灵敏」测试）。

## 以后出现差异怎么办

若测试报出「未登记」类别：先查是 iztro 升级还是引擎改动；能指到 `lib/ziwei/algorithm.ts` 或 `lib/ziwei/school-config.ts` 具体行并说清原因的，在测试的 `KNOWN_CATEGORIES` 里加判定函数，并在本文件补一节（类别名、条数、样本、代码行、原因）；指不到具体代码的不得放行。
