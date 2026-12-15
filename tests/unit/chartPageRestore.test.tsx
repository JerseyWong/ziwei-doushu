// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ChartPage from "@/app/chart/page";
import { savePendingBirth } from "@/lib/client/pendingBirth";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ loggedIn: false }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("登录回来：读出暂存的出生信息自动起盘并删除暂存", async () => {
  savePendingBirth({
    kind: "chart",
    birthInfo: { year: 1990, month: 6, day: 15, hour: 4, gender: "male", leapMonthPolicy: "split" } as never,
  });
  render(<ChartPage />);
  await screen.findByRole("button", { name: "← 重新起盘" });
  expect(localStorage.getItem("ziwei:pendingBirth")).toBeNull();
});

test("没有暂存时停留在表单页", async () => {
  render(<ChartPage />);
  expect(screen.queryByRole("button", { name: "← 重新起盘" })).toBeNull();
  expect(screen.getByRole("heading", { name: "紫微斗数排盘" })).toBeTruthy();
});
