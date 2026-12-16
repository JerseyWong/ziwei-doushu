// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { AiContent } from "@/components/AiContent";

// AI 回答渲染：模型偶尔仍会输出 Markdown 标题、列表、分隔线，不能以原始符号露出。

afterEach(cleanup);

const lines = (container: HTMLElement) =>
  [...container.firstElementChild!.children].map((el) => el.textContent ?? "");

describe("AiContent", () => {
  test("Markdown 标题、列表、分隔线不露出符号", () => {
    const text = [
      "## 整体格局",
      "命宫天府，主稳重。",
      "### **事业**",
      "* 适合稳步推进",
      "- 不宜急于求成",
      "+ **贵人**多",
      "1. 先观察",
      "2、再行动",
      "---",
      "***",
      "___",
      "| 宫位 | 主星 |",
      "|---|:---:|",
      "  **【小结】**  ",
    ].join("\n");
    const { container } = render(<AiContent text={text} />);
    const out = lines(container);
    const all = container.textContent ?? "";

    expect(all).not.toContain("#");
    expect(all).not.toContain("**");
    for (const l of out) expect(l).not.toMatch(/^\s*[*+-]\s/);
    expect(all).not.toMatch(/-{3,}|\*{3,}|_{3,}/);

    expect(out).toContain("【整体格局】");
    expect(out).toContain("【事业】");
    expect(out).toContain("【小结】");
    expect(out).toContain("· 适合稳步推进");
    expect(out).toContain("· 不宜急于求成");
    expect(out).toContain("· 贵人多");
    expect(out).toContain("1. 先观察");
    expect(out).toContain("2、再行动");
    expect(container.querySelector("strong")?.textContent).toBe("贵人");
  });

  test("既有格式照旧：小标题、粗体、星曜核对小字", () => {
    const { container } = render(
      <AiContent text={"**【命格总览】**\n你**做事稳**。\n\n<small>注：请以命盘为准。</small>"} />,
    );
    const out = lines(container);
    expect(out).toContain("【命格总览】");
    expect(out).toContain("你做事稳。");
    expect(container.querySelector("small")?.textContent).toBe("注：请以命盘为准。");
    expect(container.textContent).not.toContain("<small>");
  });
});
