import { expect, test } from "vitest";
import { buildLoginEmail, siteNameFrom } from "@/lib/server/loginEmail";

test("主题与正文为中文并含链接", () => {
  const m = buildLoginEmail("紫微命盘", "https://a/b?x=1&y=2");
  expect(m.subject).toBe("登录 紫微命盘");
  expect(m.text).toContain("https://a/b?x=1&y=2");
  expect(m.text).toContain("链接 1 小时内有效，如非本人操作请忽略");
  expect(m.html).toContain("&amp;y=2");
});

test("站点名读 SITE_NAME，缺省紫微命盘", () => {
  expect(siteNameFrom({})).toBe("紫微命盘");
  expect(siteNameFrom({ SITE_NAME: "X站" })).toBe("X站");
});
