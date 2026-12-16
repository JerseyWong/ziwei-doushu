import { expect, test } from "vitest";
import { loginHref } from "@/lib/client/loginHref";

test("站内路径带作 callbackUrl（含查询串）", () => {
  expect(loginHref("/chart")).toBe("/login?callbackUrl=%2Fchart");
  expect(loginHref("/heming?a=1&b=2")).toBe("/login?callbackUrl=%2Fheming%3Fa%3D1%26b%3D2");
});

test("首页、登录页自身与非站内路径不带 callbackUrl", () => {
  for (const p of ["/", "/login", "/login?callbackUrl=%2Fchart", "/login/sent", "//evil.com", "/\\evil.com",
    "https://evil.com/x", "chart", "/a\nb", "", null, undefined])
    expect(loginHref(p), String(p)).toBe("/login");
});
