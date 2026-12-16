import { expect, test } from "@playwright/test";
import { ADMIN_EMAIL, db, login, uniqueEmail } from "./helpers";

// 管理员账号（ADMIN_EMAILS）只有一个，用到它的用例不能并行。
test.describe.configure({ mode: "serial" });

test("未登录访问 /admin 得 404", async ({ page }) => {
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("非管理员访问 /admin 得 404", async ({ page, context }) => {
  await login(context, uniqueEmail("plain"));
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("管理员可添加白名单邮箱", async ({ page, context }) => {
  await db().query(`DELETE FROM "user" WHERE email = $1`, [ADMIN_EMAIL]);
  await login(context, ADMIN_EMAIL);
  const a = uniqueEmail("added");
  const b = uniqueEmail("added");

  const res = await page.goto("/admin");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "管理" })).toBeVisible();
  await page.getByLabel("添加邮箱（可多个，用换行、逗号或空格分隔）").fill(`${a.toUpperCase()}, ${b}\nnot-an-email`);
  await page.getByRole("button", { name: "添加", exact: true }).click();

  await expect(page.getByTestId("admin-notice")).toContainText("已添加 2 个邮箱");
  await expect(page.getByTestId("admin-notice")).toContainText("not-an-email");
  await expect(page.getByTestId(`row-${a}`)).toContainText("待首次登录");
  await expect(page.getByTestId(`row-${b}`)).toContainText("待首次登录");
  await expect(page.getByRole("columnheader", { name: "今日已用 / 上限" })).toBeVisible();
  await expect(page.getByTestId(`today-${a}`)).toHaveText("0 / 20");
  const { rows } = await db().query(`SELECT email FROM allowlist WHERE email = ANY($1) ORDER BY email`, [[a, b]]);
  expect(rows.map((r) => r.email).sort()).toEqual([a, b].sort());
});
