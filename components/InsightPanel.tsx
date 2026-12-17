'use client';
import { useEffect, useRef, useState } from 'react';
import AnalysisPanel, { type TopicHeading } from './AnalysisPanel';
import AiChat, { type PendingQuestion } from './AiChat';
import { DipperMark } from './ZiweiDecor';
import FlowHighlightsCard from './FlowHighlightsCard';
import { CHART_LOGIN_URL, savePendingChart, useAuthState } from '@/lib/client/useAuthState';
import { TOPIC_LABEL, TOPIC_PALACE_NAME, type TopicKey } from '@/lib/ziwei/db-analysis';
import type { ZiweiChart, Palace } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';
import type { FlowMoment } from '@/lib/ziwei/flow';

export { AiContent } from './AiContent';

interface InsightPanelProps {
  chart: ZiweiChart;
  selectedPalace?: Palace | null;
  view: YunxianView;
  /** 命盘上选定的农历时刻 */
  moment: FlowMoment;
  /** 运限要点点一行、提问自动切盘时改命盘时间 */
  onTimeChange: (view: YunxianView, moment: FlowMoment) => void;
}

type PanelTab = 'analysis' | 'ai';

/** 宫位 → 方面（按 TOPIC_PALACE_NAME 反查，取第一个，命宫 → overview） */
function topicForPalace(palace: Palace): TopicKey | undefined {
  return (Object.keys(TOPIC_LABEL) as TopicKey[]).find(k => TOPIC_PALACE_NAME[k] === palace.name);
}

/** 方面 → 对应宫位与其主星（空宫时为空数组） */
function headingFor(chart: ZiweiChart, topic: TopicKey): TopicHeading | undefined {
  const name = TOPIC_PALACE_NAME[topic];
  const p = chart.palaces.find(x => x.name === name);
  if (!p) return undefined;
  return { palace: name, stars: p.stars.filter(st => st.type === 'major').map(st => st.name) };
}

function LoginPrompt({ chart }: { chart: ZiweiChart }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
      <p className="text-[12px]" style={{ color: 'var(--tx-2)' }}>登录后查看</p>
      <a
        href={CHART_LOGIN_URL}
        onClick={() => savePendingChart(chart.birthInfo)}
        className="px-4 py-2 rounded-lg text-[12px] font-medium"
        style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
      >
        登录
      </a>
    </div>
  );
}

/**
 * 排盘页右侧面板：两个标签页「命盘分析 | 问 AI」，各占满整栏。
 * 命盘分析：本命盘下是 13 个方面（数据集，不计次）；其他场景默认显示运限要点（程序生成，不计次），可切回本命分析。
 * 不自动调用模型：只有用户发问或点「让 AI 展开讲讲」才请求 /api/interpret，且会自动切到「问 AI」。
 */
export default function InsightPanel({ chart, selectedPalace, view, moment, onTimeChange }: InsightPanelProps) {
  const auth = useAuthState();
  const [tab, setTab] = useState<PanelTab>('analysis');
  const [topic, setTopic] = useState<TopicKey>(() => (selectedPalace && topicForPalace(selectedPalace)) || 'overview');
  const [showNatal, setShowNatal] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null);
  const questionId = useRef(0);
  const ask = (text: string) => { setPendingQuestion({ id: ++questionId.current, text }); setTab('ai'); };

  useEffect(() => {
    if (!selectedPalace) return;
    const t = topicForPalace(selectedPalace);
    if (t) { setTopic(t); setShowNatal(true); setTab('analysis'); }
  }, [selectedPalace]);

  const natal = view === 'mingpan' || showNatal;
  const tabs: { key: PanelTab; label: string }[] = [
    { key: 'analysis', label: '命盘分析' },
    { key: 'ai', label: '问 AI' },
  ];

  return (
    <div className="relative flex flex-col min-w-0 rounded-xl overflow-hidden card-glass lg:absolute lg:inset-0 lg:min-h-0">
      <div role="tablist" aria-label="解读" className="shrink-0 flex gap-1 p-1.5" style={{ borderBottom: '1px solid var(--bdr)' }}>
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`panel-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls={`panel-${t.key}`}
            onClick={() => setTab(t.key)}
            className="flex-1 py-2 rounded-lg text-[14px] font-medium transition-colors"
            style={{
              background: tab === t.key ? 'var(--ac-bg)' : 'transparent',
              border: `1px solid ${tab === t.key ? 'var(--ac-bdr)' : 'transparent'}`,
              color: tab === t.key ? 'var(--ac)' : 'var(--tx-2)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section
        id="panel-analysis"
        aria-label="命盘分析"
        hidden={tab !== 'analysis'}
        className={`${tab === 'analysis' ? 'flex' : 'hidden'} relative flex-1 flex-col min-h-0 lg:overflow-hidden`}
      >
        <DipperMark size={150} style={{ position: 'absolute', right: 16, bottom: 34, opacity: 0.16 }} />
        {auth.status === 'user' && view !== 'mingpan' && (
          <div className="shrink-0 flex gap-1.5 px-4 pt-3" role="group" aria-label="分析内容">
            {[{ k: false, l: '运限要点' }, { k: true, l: '本命分析' }].map(o => (
              <button
                key={o.l}
                type="button"
                aria-pressed={showNatal === o.k}
                onClick={() => setShowNatal(o.k)}
                className="px-3 py-1 rounded-full text-[12px]"
                style={{
                  border: `1px solid ${showNatal === o.k ? 'var(--ac-bdr)' : 'var(--bdr)'}`,
                  background: showNatal === o.k ? 'var(--ac-bg)' : 'transparent',
                  color: showNatal === o.k ? 'var(--ac)' : 'var(--tx-2)',
                }}
              >
                {o.l}
              </button>
            ))}
          </div>
        )}
        {auth.status === 'user' && natal && (
          <AnalysisPanel
            birthInfo={chart.birthInfo}
            heading={headingFor(chart, topic)}
            topic={topic}
            onTopicChange={setTopic}
            onAskAi={ask}
          />
        )}
        {auth.status === 'user' && !natal && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <FlowHighlightsCard chart={chart} view={view} moment={moment} onJump={onTimeChange} onAsk={ask} />
          </div>
        )}
        {auth.status === 'anon' && <LoginPrompt chart={chart} />}
        {auth.status === 'loading' && (
          <p className="px-4 py-6 text-center text-[11px] animate-pulse" style={{ color: 'var(--tx-3)' }}>读取中…</p>
        )}
      </section>

      {auth.status === 'anon' ? (
        <section id="panel-ai" aria-label="AI 对话" hidden={tab !== 'ai'} className={`${tab === 'ai' ? 'block' : 'hidden'} flex-1 min-h-0`}>
          <LoginPrompt chart={chart} />
        </section>
      ) : (
        <section id="panel-ai" aria-label="AI 对话" hidden={tab !== 'ai'} className={`${tab === 'ai' ? 'flex' : 'hidden'} flex-1 flex-col min-h-0`}>
          <AiChat
            birthInfo={chart.birthInfo}
            view={view}
            moment={moment}
            onTimeJump={onTimeChange}
            topic={topic}
            pendingQuestion={pendingQuestion}
            remaining={auth.remaining}
          />
        </section>
      )}
    </div>
  );
}
