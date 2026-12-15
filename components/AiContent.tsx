/**
 * 渲染解读正文（数据集文字与 AI 回答共用）：
 * `**【标题】**` 独占一行 → 金色小标题；`**粗体**` → strong；
 * 独占一行的 `<small>…</small>`（服务器附加的星曜核对提醒）→ 小号注释，不露出标签。
 */
export function AiContent({ text, streaming }: { text: string; streaming?: boolean }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-0.5">
      {lines.map((line, i) => {
        const sectionMatch = line.match(/^\*\*【(.+?)】\*\*$/);
        if (sectionMatch) {
          return (
            <div key={i} className="pt-3 pb-0.5 first:pt-0">
              <span className="text-[11px] font-semibold tracking-wide" style={{ color: 'var(--ac)' }}>
                【{sectionMatch[1]}】
              </span>
            </div>
          );
        }
        const smallMatch = line.trim().match(/^<small>([\s\S]*)<\/small>$/);
        if (smallMatch) {
          return (
            <div key={i} className="pt-1">
              <small className="text-[10px] leading-relaxed" style={{ color: 'var(--tx-3)' }}>{smallMatch[1]}</small>
            </div>
          );
        }
        if (line.trim() === '') return <div key={i} className="h-1" />;
        const parts = line.split(/\*\*(.+?)\*\*/);
        return (
          <div key={i} className="text-[11px] leading-relaxed" style={{ color: 'var(--tx-2)' }}>
            {parts.map((part, j) =>
              j % 2 === 0
                ? part
                : <strong key={j} className="font-medium" style={{ color: 'var(--tx-1)' }}>{part}</strong>
            )}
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
