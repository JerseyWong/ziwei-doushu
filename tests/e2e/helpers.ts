import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { Pool } from "pg";
import { issueMagicLink } from "../../lib/server/magicLink";
import { TOPIC_LABEL, type TopicKey } from "../../lib/ziwei/db-analysis";

export const PORT = 3210;
export const BASE_URL = `http://localhost:${PORT}`;
/** 仅供测试的占位密钥（playwright.config.ts 把同一个值传给服务器）。 */
export const E2E_AUTH_SECRET = "e2e-only-secret-not-for-production-0123456789";
export const ADMIN_EMAIL = "admin@e2e.test";

/** 数据集库里唯一一张样例盘：1990-01-01 子时男。 */
export const SAMPLE_BIRTH = { year: 1990, month: 1, day: 1, hour: 0, gender: "male" as const };

/** 样例盘某方面的正文，带方面名，便于断言显示的是哪个方面。 */
export function sampleTopicText(topic: TopicKey): string {
  return `【${TOPIC_LABEL[topic]}】端到端样例正文：这是 1990 年 1 月 1 日子时男命的${TOPIC_LABEL[topic]}。`;
}

let pool: Pool | undefined;

/** 直连 tests/e2e/server.ts 起的应用库。 */
export function db(): Pool {
  if (!pool) {
    const url = readFileSync(path.join(process.cwd(), ".e2e", "db-url"), "utf8").trim();
    pool = new Pool({ connectionString: url, max: 2 });
  }
  return pool;
}

export function uniqueEmail(tag: string): string {
  return `${tag}-${randomUUID().slice(0, 8)}@e2e.test`;
}

/**
 * 不经邮件直接登录：加入白名单、建用户和 Auth.js 数据库会话，再写会话 Cookie
 * （http 下名为 `authjs.session-token`）。
 */
export async function login(context: BrowserContext, email: string): Promise<{ userId: string }> {
  const userId = randomUUID();
  const sessionToken = randomBytes(32).toString("hex");
  const p = db();
  await p.query(`INSERT INTO allowlist (email) VALUES ($1) ON CONFLICT DO NOTHING`, [email]);
  await p.query(`INSERT INTO "user" (id, email, "emailVerified") VALUES ($1, $2, now())`, [userId, email]);
  await p.query(`INSERT INTO session ("sessionToken", "userId", expires) VALUES ($1, $2, now() + interval '1 day')`, [
    sessionToken,
    userId,
  ]);
  await context.addCookies([
    { name: "authjs.session-token", value: sessionToken, url: BASE_URL, httpOnly: true, sameSite: "Lax" },
  ]);
  return { userId };
}

/**
 * 代替收邮件：把邮箱加入白名单，用产品自己的 issueMagicLink（同一 AUTH_SECRET）签发登录链接，
 * 令牌写进应用库，返回邮件里会出现的那条链接。访问它走的是真实的 Auth.js 回调。
 */
export async function magicLinkFor(email: string, callbackUrl: string): Promise<string> {
  await db().query(`INSERT INTO allowlist (email) VALUES ($1) ON CONFLICT DO NOTHING`, [email]);
  return issueMagicLink(
    {
      async createVerificationToken(t) {
        await db().query(`INSERT INTO "verificationToken" (identifier, token, expires) VALUES ($1, $2, $3)`, [
          t.identifier,
          t.token,
          t.expires,
        ]);
        return t;
      },
    },
    { email, callbackUrl, secret: E2E_AUTH_SECRET, siteUrl: BASE_URL },
  );
}

const selectWithOption = (page: Page, option: string): Locator =>
  page.locator("select", { has: page.locator("option", { hasText: option }) });

/** 在排盘页表单填出生信息并起盘（不选出生地，默认经度 120°）。 */
export async function castChart(
  page: Page,
  b: { year: number; month: number; day: number; clockHour: number; clockMinute: number; gender: "male" | "female" },
): Promise<void> {
  await selectWithOption(page, "年份").selectOption(String(b.year));
  await selectWithOption(page, "月份").selectOption(String(b.month));
  await selectWithOption(page, "日期").selectOption(String(b.day));
  await selectWithOption(page, "00 时").selectOption(String(b.clockHour));
  await selectWithOption(page, "00 分").selectOption(String(b.clockMinute));
  await page.getByRole("button", { name: b.gender === "male" ? "♂ 男" : "♀ 女" }).click();
  await page.getByRole("button", { name: "立即起盘 · 解命运密码" }).click();
  await expect(page.getByRole("heading", { name: "紫微斗数命盘" })).toBeVisible();
}

/** 命盘十二宫格子的文字（不含中央信息区），用来判断两次显示的是否同一张盘。 */
export async function palaceTexts(page: Page): Promise<string[]> {
  const grid = page.locator("div.grid.rounded-xl").first();
  await expect(grid).toBeVisible();
  return grid.locator(":scope > div").allInnerTexts();
}
