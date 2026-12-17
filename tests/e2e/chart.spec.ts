import { expect, test, type Page } from "@playwright/test";
import { castChart, magicLinkFor, palaceTexts, sampleTopicText, uniqueEmail } from "./helpers";

const SAMPLE_FORM = { year: 1990, month: 1, day: 1, clockHour: 0, clockMinute: 10, gender: "male" as const };

const analysis = (page: Page) => page.getByRole("region", { name: "命盘分析" });
const badge = (page: Page) => page.getByTestId("auth-badge");
const scenario = (page: Page, title: string) =>
  page.getByRole("tablist", { name: "运限" }).getByRole("tab", { name: new RegExp(`^${title}`) });
const openAi = (page: Page) => page.getByRole("tablist", { name: "解读" }).getByRole("tab", { name: "问 AI" }).click();

test("未登录排盘显示命盘与「登录后查看」", async ({ page }) => {
  await page.goto("/chart");
  await castChart(page, SAMPLE_FORM);
  expect((await palaceTexts(page)).join("")).toContain("命宫");
  // 默认打开「流年 · 今年」
  await expect(scenario(page, "流年")).toHaveAttribute("aria-selected", "true");
  await expect(analysis(page).getByText("登录后查看")).toBeVisible();
  await openAi(page);
  await expect(page.getByRole("region", { name: "AI 对话" }).getByText("登录后查看")).toBeVisible();
  await expect(badge(page).getByRole("link", { name: "登录" })).toBeVisible();
  await expect(badge(page).getByRole("link", { name: "登录" })).toHaveAttribute("href", "/login?callbackUrl=%2Fchart");
});

test("登录后恢复同一张盘：命盘分析不计次，AI 对话每条计 1 次，范围外有提示", async ({ page }) => {
  // 未登录起盘，点「登录」：暂存出生信息并跳到登录页。
  await page.goto("/chart");
  await castChart(page, SAMPLE_FORM);
  const before = await palaceTexts(page);
  await analysis(page).getByRole("link", { name: "登录" }).click();
  await expect(page).toHaveURL(/\/login\?callbackUrl=(%2F|\/)chart$/);
  await expect(page.locator('input[name="callbackUrl"]')).toHaveValue("/chart");

  // 代替收邮件：拿到同一条魔法链接并访问，走真实的 Auth.js 回调后回到排盘页。
  const link = await magicLinkFor(uniqueEmail("chart"), "/chart");
  await page.goto(link);
  await expect(page).toHaveURL(/\/chart$/);

  // 自动恢复同一张盘。
  await expect(page.getByRole("heading", { name: "紫微斗数命盘" })).toBeVisible();
  expect(await palaceTexts(page)).toEqual(before);
  await expect(badge(page)).toContainText("今日剩余 20 次");

  // 流年下命盘分析默认是运限要点；切到本命盘后是 13 个方面，默认「命格总览」，点夫妻宫切到「感情婚姻」；都不扣次数。
  await expect(page.getByTestId("flow-highlights")).toBeVisible();
  await scenario(page, "本命盘").click();
  await expect(analysis(page).getByRole("tab", { name: "命格总览" })).toHaveAttribute("aria-selected", "true");
  await expect(analysis(page).getByRole("tabpanel")).toContainText(sampleTopicText("overview"));
  await page.locator("div.grid.rounded-xl").getByText("夫妻", { exact: true }).click();
  await expect(analysis(page).getByRole("tab", { name: "感情婚姻" })).toHaveAttribute("aria-selected", "true");
  await expect(analysis(page).getByRole("tabpanel")).toContainText(sampleTopicText("love"));
  await page.evaluate(() => window.dispatchEvent(new Event("ziwei:quota-refresh")));
  await expect(badge(page)).toContainText("今日剩余 20 次");

  // AI 对话：发一条，出现回答，页头变 19 次。
  await openAi(page);
  await page.getByPlaceholder("继续追问，如：今年适合换工作吗？").fill("我的感情运势如何？");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("我的感情运势如何？")).toBeVisible();
  await expect(page.getByText("命盘显示的是倾向，不是定数")).toBeVisible();
  await expect(badge(page)).toContainText("今日剩余 19 次");

  // 范围外：1940 年出生的盘提示数据集范围。
  await page.getByRole("button", { name: "← 重新起盘" }).click();
  await castChart(page, { ...SAMPLE_FORM, year: 1940 });
  await scenario(page, "本命盘").click();
  await expect(analysis(page).getByRole("tabpanel")).toContainText("数据集仅收录 1950–2050 年出生");
  await expect(badge(page)).toContainText("今日剩余 19 次");
});
