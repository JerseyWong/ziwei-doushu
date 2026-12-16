import { afterEach, expect, test, vi } from "vitest";

// 数据集连接池：缺连接串时明确报错；池上挂 error 监听，空闲连接被断时不让进程崩溃。

const pools: Array<{ opts: unknown; on: ReturnType<typeof vi.fn> }> = [];
vi.mock("pg", () => ({
  Pool: class {
    on = vi.fn();
    query = vi.fn(async () => ({ rows: [] }));
    constructor(public opts: unknown) {
      pools.push(this as never);
    }
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  pools.length = 0;
});

test("缺 DATASET_DATABASE_URL 时抛明确错误，不建池", async () => {
  vi.stubEnv("DATASET_DATABASE_URL", "");
  const { getDatasetQuery } = await import("@/lib/dataset/read");
  expect(() => getDatasetQuery()).toThrow("DATASET_DATABASE_URL is not set");
  expect(pools).toHaveLength(0);
});

test("建池时挂 error 监听，监听只记日志不抛", async () => {
  vi.stubEnv("DATASET_DATABASE_URL", "postgres://example.invalid/db");
  const { getDatasetQuery } = await import("@/lib/dataset/read");
  getDatasetQuery();
  getDatasetQuery();
  expect(pools).toHaveLength(1);
  expect(pools[0].opts).toMatchObject({ connectionString: "postgres://example.invalid/db" });
  const call = pools[0].on.mock.calls.find((c) => c[0] === "error");
  expect(call).toBeDefined();
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(() => call![1](new Error("terminated"))).not.toThrow();
  expect(err).toHaveBeenCalledWith("dataset pool error", "terminated");
  err.mockRestore();
});
