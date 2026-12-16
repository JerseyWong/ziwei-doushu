// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { ThemeProvider, useTheme } from "@/components/ThemeProvider";

function Probe() {
  const { theme } = useTheme();
  return <span data-testid="t">{theme}</span>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

test("首帧与服务器一致（dark），挂载后切到已保存的浅色主题", async () => {
  // 模拟 layout 内联脚本已按 localStorage 设好 <html data-theme="light">
  localStorage.setItem("ziwei-theme", "light");
  document.documentElement.setAttribute("data-theme", "light");
  // 服务器 HTML 永远按 dark 渲染
  expect(renderToString(<ThemeProvider><Probe /></ThemeProvider>)).toContain(">dark<");
  render(<ThemeProvider><Probe /></ThemeProvider>);
  await waitFor(() => expect(screen.getByTestId("t").textContent).toBe("light"));
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");
});

test("没有保存过主题时保持深色", async () => {
  render(<ThemeProvider><Probe /></ThemeProvider>);
  await waitFor(() => expect(document.documentElement.getAttribute("data-theme")).toBe("dark"));
  expect(screen.getByTestId("t").textContent).toBe("dark");
});
