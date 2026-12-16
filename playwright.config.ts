import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, defineConfig, devices } from "@playwright/test";
import { ADMIN_EMAIL, BASE_URL, E2E_AUTH_SECRET, PORT } from "./tests/e2e/helpers";

/**
 * 本机缓存的 Chromium 与当前 Playwright 期望的版本不一致时，不自动下载，
 * 改用缓存里最新的 chromium_headless_shell。也可用 E2E_CHROMIUM_PATH 直接指定。
 */
function chromiumExecutable(): string | undefined {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  if (existsSync(chromium.executablePath())) return undefined;
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Caches", "ms-playwright")
      : process.platform === "win32"
        ? path.join(os.homedir(), "AppData", "Local", "ms-playwright")
        : path.join(os.homedir(), ".cache", "ms-playwright"));
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache)
    .filter((d) => /^chromium_headless_shell-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const d of dirs) {
    for (const sub of readdirSync(path.join(cache, d))) {
      for (const exe of ["chrome-headless-shell", "chrome-headless-shell.exe"]) {
        const p = path.join(cache, d, sub, exe);
        if (existsSync(p)) return p;
      }
    }
  }
  return undefined;
}

const executablePath = chromiumExecutable();

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  // 所有请求共用一个内存 PGlite，并发不宜高。
  workers: 2,
  use: { baseURL: BASE_URL },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...(executablePath ? { launchOptions: { executablePath } } : {}) },
    },
  ],
  webServer: {
    // tests/e2e/server.ts 起应用库与数据集库两个 PGlite，写 .e2e/db-url，再以它们运行 `next start`。
    command: "npm run build && tsx tests/e2e/server.ts",
    url: `${BASE_URL}/`,
    // 不复用：已在运行的服务器连的不是本次的测试库。
    reuseExistingServer: false,
    timeout: 300_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
    env: {
      E2E_APP_PORT: String(PORT),
      AI_PROVIDER: "fake",
      FAKE_AI_DELAY_MS: "40",
      AUTH_SECRET: E2E_AUTH_SECRET,
      AUTH_TRUST_HOST: "true",
      SITE_URL: BASE_URL,
      ADMIN_EMAILS: ADMIN_EMAIL,
      DAILY_MESSAGE_LIMIT: "20",
      GLOBAL_DAILY_LIMIT: "1000",
    },
  },
});
