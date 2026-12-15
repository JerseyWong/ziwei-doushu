import { beforeAll, describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { chartKey, encodeIds } from "@/lib/dataset/codec";
import { readTopic, type DatasetQuery } from "@/lib/dataset/read";
import type { BirthInfo } from "@/lib/ziwei/types";

const b: BirthInfo = { year: 1990, month: 1, day: 1, hour: 0, gender: "male" };
const PARAS = ["第一段\n\n\n含三换行", "  第二段带空白  "];
let q: DatasetQuery;

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(fs.readFileSync(path.join(process.cwd(), "db/dataset-schema.sql"), "utf8"));
  await pg.query("insert into paragraphs values (1,$1),(2,$2),(3,'其他')", PARAS);
  await pg.query("insert into topic_texts values (10,$1),(11,$2)", [encodeIds([1, 2]), encodeIds([3])]);
  const cols = "overview,personality,love,career,wealth,health,family,children,move,friends,home,spirit,parents";
  await pg.query(
    `insert into charts (chart_key, ms, ${cols}) values ($1,'紫微',10,11,11,11,11,11,11,11,11,11,11,11,11)`,
    [chartKey(b)],
  );
  q = (sql, params) => pg.query(sql, params as any[]) as Promise<{ rows: any[] }>;
});

describe("readTopic", () => {
  test("拼回原文（含连续换行与首尾空白）", async () => {
    expect(await readTopic(q, b, "overview")).toEqual({ found: true, text: PARAS.join("\n\n") });
    expect(await readTopic(q, b, "love")).toEqual({ found: true, text: "其他" });
  });
  test("1949 年 out_of_range", async () => {
    expect(await readTopic(q, { ...b, year: 1949 }, "overview")).toEqual({ found: false, reason: "out_of_range" });
  });
  test("无此盘 not_found", async () => {
    expect(await readTopic(q, { ...b, day: 2 }, "overview")).toEqual({ found: false, reason: "not_found" });
  });
  test("leapMonthPolicy 非 split 返回 not_found，split 与缺省可查", async () => {
    const nb = { ...b, leapMonthPolicy: "next-month" };
    expect(await readTopic(q, nb, "overview")).toEqual({ found: false, reason: "not_found" });
    expect((await readTopic(q, { ...b, leapMonthPolicy: "split" }, "overview")).found).toBe(true);
  });
});
