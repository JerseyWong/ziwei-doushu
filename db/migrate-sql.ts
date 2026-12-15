// Prints all drizzle migrations as one SQL script (journal order), to paste into Neon's SQL Editor.
import fs from "node:fs";
import path from "node:path";

const dir = path.join(process.cwd(), "drizzle");
const journal = JSON.parse(fs.readFileSync(path.join(dir, "meta", "_journal.json"), "utf8")) as {
  entries: { tag: string }[];
};
const parts = journal.entries.map((e) => {
  const body = fs.readFileSync(path.join(dir, `${e.tag}.sql`), "utf8").replace(/--> statement-breakpoint\n?/g, "");
  return `-- ${e.tag}\n${body.trim()}\n`;
});
process.stdout.write(parts.join("\n"));
