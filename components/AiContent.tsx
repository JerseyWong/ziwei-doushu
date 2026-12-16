import type { ReactNode } from 'react';

/** 独占一行的 `**【标题】**`。 */
const SECTION = /^\*\*【(.+?)】\*\*$/;
/** Markdown 标题 `## 标题`（模型不守格式要求时的兜底）。 */
const MD_HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
/** 分隔线 `---` / `***` / `___`。 */
const MD_RULE = /^(-{3,}|\*{3,}|_{3,})$/;
/** 表格分隔行 `|---|:---:|`。 */
const MD_TABLE_RULE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/;
/** 无序列表 `* ` / `- ` / `+ `。 */
const MD_BULLET = /^[-*+]\s+(.*)$/;

function inline(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/).map((part, j) =>
    j % 2 === 0
      ? part
      : <strong key={j} className="font-medium" style={{ color: 'var(--tx-1)' }}>{part}</strong>
  );
}

function sectionTitle(raw: string): string {
  return raw.replace(/\*\*/g, '').replace(/^【(.*)】$/, '$1').trim();
}

/**
 * 渲染解读正文（数据集文字与 AI 回答共用）：
 * `**【标题】**` 或 Markdown 标题独占一行 → 金色小标题；`**粗体**` → strong；
 * `* ` / `- ` / `+ ` 列表 → 「· 」项目；编号列表照原样；分隔线与表格分隔行 → 空行；
 * 独占一行的 `<small>…</small>`（服务器附加的星曜核对提醒）→ 小号注释，不露出标签。
 */
export function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-0.5">
      {lines.map((raw, i) => {
        const line = raw.trim();
        const sectionMatch = line.match(SECTION) ?? line.match(MD_HEADING);
        if (sectionMatch) {
          return (
            <div key={i} className="pt-3 pb-0.5 first:pt-0">
              <span className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--ac)' }}>
                【{sectionTitle(sectionMatch[1])}】
              </span>
            </div>
          );
        }
        const smallMatch = line.match(/^<small>([\s\S]*)<\/small>$/);
        if (smallMatch) {
          return (
            <div key={i} className="pt-1">
              <small className="text-[10px] leading-relaxed" style={{ color: 'var(--tx-3)' }}>{smallMatch[1]}</small>
            </div>
          );
        }
        if (line === '' || MD_RULE.test(line) || MD_TABLE_RULE.test(line)) return <div key={i} className="h-1" />;
        const bullet = line.match(MD_BULLET);
        return (
          <div key={i} className="text-[11px] leading-relaxed" style={{ color: 'var(--tx-2)' }}>
            {bullet ? ['· ', ...inline(bullet[1])] : inline(raw)}
          </div>
        );
      })}
      {streaming && (
        <span
          className="inline-block w-1.5 h-3 ml-0.5 animate-pulse rounded-sm align-middle"
          style={{ background: 'var(--ac)', opacity: 0.6 }}
        />
      )}
    </div>
  );
}
