'use client';
import { useMemo } from 'react';
import { flowHighlights } from '@/lib/ziwei/flowHighlights';
import type { FlowMoment } from '@/lib/ziwei/flow';
import type { ZiweiChart } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';

const HUA_COLOR: Record<string, string> = { 禄: '#22c55e', 权: '#3b82f6', 科: '#ca8a04', 忌: '#ef4444' };

interface Props {
  chart: ZiweiChart;
  view: YunxianView;
  moment: FlowMoment;
  onJump: (view: YunxianView, moment: FlowMoment) => void;
  onAsk: (text: string) => void;
}

/** 运限要点：程序按盘面生成，不调模型、不计次 */
export default function FlowHighlightsCard({ chart, view, moment, onJump, onAsk }: Props) {
  const h = useMemo(() => flowHighlights(chart, view, moment), [chart, view, moment]);
  if (!h) return null;
  return (
    <div data-testid="flow-highlights" className="px-4 pt-3 pb-4 space-y-4 text-[14px] leading-[1.8]" style={{ color: 'var(--tx-2)' }}>
      <div>
        <h3 className="text-[16px] font-semibold" style={{ color: 'var(--tx-1)' }}>{h.title} · 运限要点</h3>
        <p className="text-[11px]" style={{ color: 'var(--tx-3)' }}>按盘面自动整理，不消耗次数；想深入可让 AI 展开。</p>
      </div>

      {h.ming === null ? (
        <p>此时尚未出生或超出已排大限范围，无此运限。</p>
      ) : (
        <>
          <p style={{ color: 'var(--tx-1)' }}>{h.ming}</p>

          {h.transforms.length > 0 && (
            <section aria-label="四化">
              <h4 className="text-[13px] font-semibold mb-1" style={{ color: 'var(--ac)' }}>【四化落宫】</h4>
              <ul className="space-y-1">
                {h.transforms.map(t => (
                  <li key={t.hua}>
                    <span className="font-medium" style={{ color: HUA_COLOR[t.hua] }}>{t.star}化{t.hua}</span>
                    {t.palace && <> → 入本命{t.palace}</>}：{t.text.replace(/^[^：]*：/, '')}
                    {t.palace && <span className="text-[12px]" style={{ color: 'var(--tx-3)' }}>（{t.text.split('：')[0]}）</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {h.overlaps.length > 0 && (
            <section aria-label="叠宫提醒">
              <h4 className="text-[13px] font-semibold mb-1" style={{ color: 'var(--ac)' }}>【叠宫提醒】</h4>
              <ul className="space-y-1">
                {h.overlaps.map(o => <li key={o}>· {o}</li>)}
              </ul>
            </section>
          )}
        </>
      )}

      {h.rows.length > 0 && (
        <section aria-label={h.rowsTitle}>
          <h4 className="text-[13px] font-semibold mb-1.5" style={{ color: 'var(--ac)' }}>【{h.rowsTitle}】</h4>
          <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--bdr)' }}>
            {h.rows.map((r, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onJump(r.view, r.moment)}
                aria-current={r.current || undefined}
                className="w-full grid grid-cols-[5.5em_1fr_1fr_1fr] gap-2 px-3 py-1.5 text-left text-[13px] hover:opacity-80"
                style={{
                  borderTop: i ? '1px solid var(--bdr)' : undefined,
                  background: r.current ? 'var(--ac-bg)' : 'transparent',
                  color: r.current ? 'var(--ac)' : 'var(--tx-2)',
                }}
              >
                <span className="font-medium tabular-nums">{r.label}</span>
                <span>命在{r.ming}</span>
                <span style={{ color: HUA_COLOR['禄'] }}>{r.lu ? `禄入${r.lu}` : '—'}</span>
                <span style={{ color: HUA_COLOR['忌'] }}>{r.ji ? `忌入${r.ji}` : '—'}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => onAsk(`请结合我的命盘，详细讲讲${h.title}的运势重点与需要留意的地方。`)}
        className="px-3.5 py-2 rounded-lg text-[13px] font-medium"
        style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
      >
        ✦ 让 AI 展开讲讲（计 1 次）
      </button>
    </div>
  );
}
