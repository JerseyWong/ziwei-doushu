/**
 * 把 docs/tianji-ziwei/entries.jsonl（倪师《天纪》紫微斗数原话）转成服务器可直接 import 的模块
 * lib/server/grounding/entries.generated.ts，只保留检索要用的字段。
 *
 * 生成文件提交进仓库，`npm run build` 前不需要再跑；只有更新 entries.jsonl 时重跑：
 *   npx tsx scripts/build-quotes.ts
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const src = path.join(root, "docs/tianji-ziwei/entries.jsonl");
const out = path.join(root, "lib/server/grounding/entries.generated.ts");

type Entry = { quote: string; h2: string; h3: string; t_hms: string; part: number; book: string };

const entries: Entry[] = fs
  .readFileSync(src, "utf8")
  .split("\n")
  .filter((l) => l.trim() !== "")
  .map((l, i) => {
    const r = JSON.parse(l);
    for (const k of ["quote", "h2", "h3", "t_hms", "book"] as const)
      if (typeof r[k] !== "string") throw new Error(`第 ${i + 1} 行缺少字段 ${k}`);
    if (!Number.isInteger(r.part)) throw new Error(`第 ${i + 1} 行 part 不是整数`);
    return { quote: r.quote, h2: r.h2, h3: r.h3, t_hms: r.t_hms, part: r.part, book: r.book };
  });

const body =
  "// 由 scripts/build-quotes.ts 从 docs/tianji-ziwei/entries.jsonl 生成，请勿手改。\n" +
  "// 内容许可见 docs/tianji-ziwei/LICENSE.md（CC BY-NC-SA 4.0）。\n\n" +
  "export type TianjiEntry = { quote: string; h2: string; h3: string; t_hms: string; part: number; book: string };\n\n" +
  "export const TIANJI_ENTRIES: readonly TianjiEntry[] = [\n" +
  entries.map((e) => `  ${JSON.stringify(e)},`).join("\n") +
  "\n];\n";

fs.writeFileSync(out, body);
console.log(`已写出 ${entries.length} 条到 ${path.relative(root, out)}`);
