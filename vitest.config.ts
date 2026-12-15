import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  // PGlite boots a WASM Postgres per test file; under full parallel load the 5s default flakes.
  test: { include: ["tests/unit/**/*.test.ts"], testTimeout: 20_000 },
});
