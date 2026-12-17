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
/** 正文里的小标题列表（阅读面板目录用），顺序与渲染出的 data-section 序号一致 */
export function sectionTitles(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const m = raw.trim().match(SECTION) ?? raw.trim().match(MD_HEADING);
    if (m) out.push(sectionTitle(m[1]));
  }
  return out;
}

const SIZES = {
  md: { body: 'text-[15px] leading-[1.9]', head: 'text-[15px]' },
  lg: { body: 'text-[16px] leading-[2]', head: 'text-[17px]' },
} as const;

export function AiContent({ text, streaming, size = 'md' }: { text: string; streaming?: boolean; size?: keyof typeof SIZES }) {
  const lines = text.split('\n');
  const sz = SIZES[size];
  let sectionIndex = 0;
  return (
    <div className="space-y-1">
      {lines.map((raw, i) => {
        const line = raw.trim();
        const sectionMatch = line.match(SECTION) ?? line.match(MD_HEADING);
        if (sectionMatch) {
          return (
            <div key={i} className="pt-4 pb-1 first:pt-0 scroll-mt-3" data-section={sectionIndex++}>
              <span className={`${sz.head} font-semibold tracking-wide`} style={{ color: 'var(--ac)' }}>
                【{sectionTitle(sectionMatch[1])}】
              </span>
            </div>
          );
        }
        const smallMatch = line.match(/^<small>([\s\S]*)<\/small>$/);
        if (smallMatch) {
          return (
            <div key={i} className="pt-1">
              <small className="text-[12px] leading-relaxed" style={{ color: 'var(--tx-3)' }}>{smallMatch[1]}</small>
            </div>
          );
        }
        if (line === '' || MD_RULE.test(line) || MD_TABLE_RULE.test(line)) return <div key={i} className="h-1" />;
        const bullet = line.match(MD_BULLET);
        return (
          <div key={i} className={sz.body} style={{ color: 'var(--tx-2)' }}>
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
