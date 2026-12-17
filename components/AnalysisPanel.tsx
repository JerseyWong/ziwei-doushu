'use client';
import { useEffect, useRef, useState } from 'react';
import { AiContent } from './AiContent';
import Reader from './Reader';
import { TopicIcon } from './ZiweiDecor';
import { refreshQuota } from '@/lib/client/useAuthState';
import { TOPIC_LABEL, type TopicKey } from '@/lib/ziwei/db-analysis';
import type { BirthInfo } from '@/lib/ziwei/types';

const TOPIC_KEYS = Object.keys(TOPIC_LABEL) as TopicKey[];

type Result =
  | { kind: 'found'; text: string }
  | { kind: 'missing'; reason: string }
  | { kind: 'error' };

/** 当前方面对应的宫位与主星，显示在正文标题旁 */
export interface TopicHeading { palace: string; stars: string[] }

interface AnalysisPanelProps {
  birthInfo: BirthInfo;
  heading?: TopicHeading;
  topic: TopicKey;
  onTopicChange: (topic: TopicKey) => void;
  onAskAi: (question: string) => void;
}

/**
 * 命盘分析：13 个方面标签 + 数据集正文 + 署名。按需请求 /api/analysis，
 * 结果按「方面 + 出生信息」缓存；只显示与当前方面、当前出生信息相符的结果，
 * 晚到的旧响应只进缓存，不会盖掉当前标签的内容。
 */
export default function AnalysisPanel({ birthInfo, heading, topic, onTopicChange, onAskAi }: AnalysisPanelProps) {
  const key = `${topic}|${JSON.stringify(birthInfo)}`;
  const [results, setResults] = useState<Record<string, Result>>({});
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (resultsRef.current[key]) return;
    const ctrl = new AbortController();
    const store = (r: Result) => setResults(prev => ({ ...prev, [key]: r }));
    fetch('/api/analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ birthInfo, topic }),
      signal: ctrl.signal,
    })
      .then(async res => {
        if (res.status === 401) { refreshQuota(); return; } // 会话已失效：让面板切回「登录后查看」
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        store(body?.found && typeof body.text === 'string'
          ? { kind: 'found', text: body.text }
          : { kind: 'missing', reason: String(body?.reason ?? 'not_found') });
      })
      .catch(() => { if (!ctrl.signal.aborted) store({ kind: 'error' }); });
    return () => ctrl.abort();
    // key 已包含 topic 与 birthInfo
  }, [key, retryNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = results[key];
  const [reading, setReading] = useState(false);

  return (
    <div className="flex flex-col lg:min-h-0 lg:h-full">
      <div className="shrink-0 px-4 pt-3.5 pb-1 flex items-center gap-1.5 text-[11px] tracking-widest" style={{ color: 'var(--tx-3)' }}>
        <span style={{ color: 'var(--ac)' }}>✦</span>命盘分析
        <span className="ml-auto tracking-normal text-[10px]">点命盘上的宫位也能切换</span>
      </div>
      <div
        role="tablist"
        aria-label="命盘分析方面"
        className="shrink-0 grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5 px-4 pt-2 pb-3"
      >
        {TOPIC_KEYS.map(k => {
          const active = k === topic;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTopicChange(k)}
              className="inline-flex items-center justify-center gap-1 px-1 py-1.5 text-[12px] font-medium rounded-lg whitespace-nowrap transition-colors duration-150 hover:opacity-90"
              style={{
                background: active ? 'var(--ac-bg)' : 'var(--bg-card)',
                border: `1px solid ${active ? 'var(--ac-bdr)' : 'var(--bdr)'}`,
                color: active ? 'var(--ac)' : 'var(--tx-2)',
              }}
            >
              <TopicIcon topic={k} size={12} />
              {TOPIC_LABEL[k]}
            </button>
          );
        })}
      </div>

      <div className="shrink-0 mx-4 pt-3 pb-2 flex items-baseline gap-2 flex-wrap" style={{ borderTop: '1px solid var(--bdr)' }}>
        <h3 className="text-[16px] font-semibold" style={{ color: 'var(--tx-1)' }}>{TOPIC_LABEL[topic]}</h3>
        {heading && (
          <span className="text-[11px]" style={{ color: 'var(--tx-3)' }}>
            {heading.palace.endsWith('宫') ? heading.palace : `${heading.palace}宫`} · {heading.stars.length ? heading.stars.join(' ') : '空宫'}
          </span>
        )}
        {current?.kind === 'found' && (
          <button
            type="button"
            onClick={() => setReading(true)}
            aria-haspopup="dialog"
            className="ml-auto text-[12px] px-2 py-0.5 rounded-md"
            style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}
          >
            ⤢ 展开阅读
          </button>
        )}
      </div>
      {current?.kind === 'found' && (
        <Reader open={reading} onClose={() => setReading(false)} title={TOPIC_LABEL[topic]} subtitle={heading ? `${heading.palace.endsWith('宫') ? heading.palace : `${heading.palace}宫`} · ${heading.stars.join(' ') || '空宫'}` : undefined} text={current.text} />
      )}

      <div role="tabpanel" aria-label={TOPIC_LABEL[topic]} className="lg:flex-1 lg:overflow-y-auto overscroll-contain px-4 pt-1 pb-3 lg:min-h-0">
        {!current && (
          <p className="text-[12px] animate-pulse" style={{ color: 'var(--tx-3)' }}>读取中…</p>
        )}
        {current?.kind === 'found' && (
          <>
            <AiContent text={current.text} />
            <button
              type="button"
              onClick={() => onAskAi(`请在【${TOPIC_LABEL[topic]}】这部分解读的基础上，结合我的命盘展开讲讲。`)}
              className="mt-4 px-3.5 py-2 rounded-lg text-[13px] font-medium"
              style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
            >
              ✦ 让 AI 展开讲讲（计 1 次）
            </button>
          </>
        )}
        {current?.kind === 'missing' && (
          <p className="text-[13px]" style={{ color: 'var(--tx-2)' }}>
            {current.reason === 'out_of_range' ? '数据集仅收录 1950–2050 年出生' : '数据集中没有找到这张盘的解读'}
          </p>
        )}
        {current?.kind === 'error' && (
          <p className="text-[13px]" style={{ color: 'var(--tx-2)' }}>
            命盘分析读取失败。
            <button
              type="button"
              onClick={() => {
                setResults(prev => { const next = { ...prev }; delete next[key]; return next; });
                setRetryNonce(n => n + 1);
              }}
              className="ml-1 underline"
              style={{ color: 'var(--ac)' }}
            >
              重试
            </button>
          </p>
        )}
      </div>

      <div className="shrink-0 px-4 pb-2.5 pt-1.5 text-[10px]" style={{ color: 'var(--tx-3)' }}>
        解读数据：<a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>紫微斗数开源解读数据集 v5.0</a>
        {' · '}<a href="https://ouranic.cn" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>Ouranic</a>
        {' · 作者 王多鱼AI · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>CC BY 4.0</a>
      </div>
    </div>
  );
}
