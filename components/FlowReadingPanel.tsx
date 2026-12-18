'use client';
import { useEffect, useRef, useState } from 'react';
import { AiContent } from './AiContent';
import Reader from './Reader';
import { TopicIcon } from './ZiweiDecor';
import { refreshQuota } from '@/lib/client/useAuthState';
import { TOPIC_LABEL, type TopicKey } from '@/lib/ziwei/db-analysis';
import type { BirthInfo } from '@/lib/ziwei/types';

const TOPIC_KEYS = Object.keys(TOPIC_LABEL) as TopicKey[];
const HUA = ['禄', '权', '科', '忌'];

export type FlowReadingKind = 'daxian' | 'liunian';

type Reading =
  | { kind: 'daxian'; step: number; age: [number, number]; palace: string; c: Record<TopicKey, string> }
  | { kind: 'liunian'; age: number; year: number; palace: string; stem: string; sihua: string[]; c: Record<TopicKey, string> };

type Result =
  | { kind: 'found'; reading: Reading }
  | { kind: 'missing'; reason: string }
  | { kind: 'error' };

const gong = (p: string) => (p.endsWith('宫') ? p : `${p}宫`);

function subtitleOf(r: Reading): string {
  if (r.kind === 'daxian') return `第 ${r.step} 步大限 · ${r.age[0]}–${r.age[1]} 岁 · 落本命${gong(r.palace)}`;
  const hua = r.sihua.map((s, i) => `${s}${HUA[i]}`).join(' ');
  return `${r.year} 年 · 虚岁 ${r.age} · 小限在本命${gong(r.palace)} · ${r.stem}年四化 ${hua}`;
}

function missingText(kind: FlowReadingKind, reason: string): string {
  if (reason === 'not_configured') return '大限、流年解读暂未开放。';
  if (reason === 'not_found') return '数据集中没有找到这张盘的解读。';
  return kind === 'daxian' ? '这一年还在童限，尚未起大限，可以看「运限要点」。' : '流年解读只收录虚岁 1–100 岁。';
}

interface FlowReadingPanelProps {
  birthInfo: BirthInfo;
  kind: FlowReadingKind;
  /** 虚岁：大限取覆盖这一岁的那一步，流年取这一岁 */
  age: number;
  topic: TopicKey;
  onTopicChange: (topic: TopicKey) => void;
  onAskAi: (question: string) => void;
}

/**
 * 大限 / 流年解读：原作者最终版数据集（R2），13 个方面，不计次。
 * 结果按「类别 + 虚岁 + 出生信息」缓存（13 个方面一次取回）；晚到的旧响应只进缓存。
 */
export default function FlowReadingPanel({ birthInfo, kind, age, topic, onTopicChange, onAskAi }: FlowReadingPanelProps) {
  const key = `${kind}|${age}|${JSON.stringify(birthInfo)}`;
  const [results, setResults] = useState<Record<string, Result>>({});
  const resultsRef = useRef(results);
  resultsRef.current = results;
  const [retryNonce, setRetryNonce] = useState(0);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (resultsRef.current[key]) return;
    if (!Number.isInteger(age) || age < 1 || age > 100) {
      setResults(prev => ({ ...prev, [key]: { kind: 'missing', reason: 'out_of_range' } }));
      return;
    }
    const ctrl = new AbortController();
    const store = (r: Result) => setResults(prev => ({ ...prev, [key]: r }));
    fetch('/api/flow-reading', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ birthInfo, kind, age }),
      signal: ctrl.signal,
    })
      .then(async res => {
        if (res.status === 401) { refreshQuota(); return; }
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        store(body?.found && body.reading?.c
          ? { kind: 'found', reading: body.reading as Reading }
          : { kind: 'missing', reason: String(body?.reason ?? 'not_found') });
      })
      .catch(() => { if (!ctrl.signal.aborted) store({ kind: 'error' }); });
    return () => ctrl.abort();
  }, [key, retryNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = results[key];
  const label = kind === 'daxian' ? '大限解读' : '流年解读 · 倪师小限看法';
  const text = current?.kind === 'found' ? current.reading.c[topic] ?? '' : '';
  const subtitle = current?.kind === 'found' ? subtitleOf(current.reading) : undefined;

  return (
    <div className="flex flex-col lg:min-h-0 lg:h-full">
      <div className="shrink-0 px-4 pt-3.5 pb-1 flex items-center gap-1.5 text-[11px] tracking-widest" style={{ color: 'var(--tx-3)' }}>
        <span style={{ color: 'var(--ac)' }}>✦</span>{label}
      </div>
      {kind === 'liunian' && (
        <p className="shrink-0 px-4 pb-1 text-[11px]" style={{ color: 'var(--tx-3)' }}>
          倪师看流年以小限宫为这一年的命宫、四化用当年天干；命盘上的「流年命宫」按太岁宫，两种看法并存。
        </p>
      )}
      <div
        role="tablist"
        aria-label={`${label}方面`}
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
        {subtitle && <span className="text-[11px]" style={{ color: 'var(--tx-3)' }}>{subtitle}</span>}
        {text && (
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
      {text && (
        <Reader open={reading} onClose={() => setReading(false)} title={`${TOPIC_LABEL[topic]} · ${kind === 'daxian' ? '大限' : '流年'}`} subtitle={subtitle} text={text} />
      )}

      <div role="tabpanel" aria-label={TOPIC_LABEL[topic]} className="lg:flex-1 lg:overflow-y-auto overscroll-contain px-4 pt-1 pb-3 lg:min-h-0">
        {!current && <p className="text-[12px] animate-pulse" style={{ color: 'var(--tx-3)' }}>读取中…</p>}
        {current?.kind === 'found' && (
          <>
            <AiContent text={text} />
            <button
              type="button"
              onClick={() => onAskAi(`请在这${kind === 'daxian' ? '步大限' : '一年'}【${TOPIC_LABEL[topic]}】解读的基础上，结合我的命盘展开讲讲。`)}
              className="mt-4 px-3.5 py-2 rounded-lg text-[13px] font-medium"
              style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
            >
              ✦ 让 AI 展开讲讲（计 1 次）
            </button>
          </>
        )}
        {current?.kind === 'missing' && (
          <p className="text-[13px]" style={{ color: 'var(--tx-2)' }}>{missingText(kind, current.reason)}</p>
        )}
        {current?.kind === 'error' && (
          <p className="text-[13px]" style={{ color: 'var(--tx-2)' }}>
            解读读取失败。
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
        解读数据：<a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>紫微斗数全量开源数据集 · 最终版</a>
        {' · 作者 王多鱼AI · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>CC BY 4.0</a>
        {' · 倪师原话 '}<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: 'inherit' }}>CC BY-NC-SA 4.0</a>
      </div>
    </div>
  );
}
