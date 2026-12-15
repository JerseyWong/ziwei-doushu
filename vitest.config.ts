import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
      // lib/ziwei/patterns.ts 带 `import 'server-only'`；测试里按服务器端处理，换成 Next 自带的空模块。
      "server-only": path.resolve(__dirname, "node_modules/next/dist/compiled/server-only/empty.js"),
    },
  },
  // tsconfig 的 jsx 为 preserve（交给 Next）；组件测试在这里改用 React 自动运行时。
  oxc: { jsx: { runtime: "automatic" } },
  // PGlite boots a WASM Postgres per test file; under full parallel load the 5s default flakes.
  test: { include: ["tests/unit/**/*.test.{ts,tsx}"], testTimeout: 20_000 },
});
