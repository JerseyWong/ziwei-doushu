'use client';
import { useEffect, useRef, useState } from 'react';
import AnalysisPanel, { type TopicHeading } from './AnalysisPanel';
import AiChat, { type PendingQuestion } from './AiChat';
import { DipperMark } from './ZiweiDecor';
import { CHART_LOGIN_URL, savePendingChart, useAuthState } from '@/lib/client/useAuthState';
import { TOPIC_LABEL, TOPIC_PALACE_NAME, type TopicKey } from '@/lib/ziwei/db-analysis';
import type { ZiweiChart, Palace } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';
import type { FlowMoment } from '@/lib/ziwei/flow';

export { AiContent } from './AiContent';

interface InsightPanelProps {
  chart: ZiweiChart;
  selectedPalace?: Palace | null;
  view?: YunxianView;
  liunianYear?: number;
  /** 命盘上选定的农历时刻（流月/流日/流时用） */
  moment?: FlowMoment;
}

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
 * 排盘页右侧面板：上为命盘分析（数据集，不计次），下为 AI 对话（每条计 1 次）。
 * 不自动调用模型：只有用户发问或点「让 AI 展开讲讲」才请求 /api/interpret。
 */
export default function InsightPanel({ chart, selectedPalace, view = 'mingpan', liunianYear, moment }: InsightPanelProps) {
  const auth = useAuthState();
  const [topic, setTopic] = useState<TopicKey>(() => (selectedPalace && topicForPalace(selectedPalace)) || 'overview');
  const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null);
  const [chatActive, setChatActive] = useState(false);
  const questionId = useRef(0);

  useEffect(() => {
    if (!selectedPalace) return;
    const t = topicForPalace(selectedPalace);
    if (t) setTopic(t);
  }, [selectedPalace]);

  const year = liunianYear ?? new Date().getFullYear();

  return (
    <div className="relative flex flex-col min-w-0 rounded-xl overflow-hidden card-glass lg:absolute lg:inset-0 lg:min-h-0">
      <section
        aria-label="命盘分析"
        // 桌面端面板与命盘等高：对话未开始时分析区占满，开始后上下约各一半。手机上随内容自然变高、整页滚动。
        className={`${chatActive ? 'lg:basis-[48%] lg:shrink-0' : 'lg:flex-1'} relative flex flex-col lg:min-h-0`}
        style={{ borderBottom: '1px solid var(--bdr)' }}
      >
        {/* 北斗七星水印：放在分析区右下角、署名上方，纯装饰 */}
        <DipperMark size={150} style={{ position: 'absolute', right: 16, bottom: 34, opacity: 0.16 }} />
        {auth.status === 'user' && (
          <AnalysisPanel
            birthInfo={chart.birthInfo}
            heading={headingFor(chart, topic)}
            topic={topic}
            onTopicChange={setTopic}
            onAskAi={text => setPendingQuestion({ id: ++questionId.current, text })}
          />
        )}
        {auth.status === 'anon' && <LoginPrompt chart={chart} />}
        {auth.status === 'loading' && (
          <p className="px-4 py-6 text-center text-[10px] animate-pulse" style={{ color: 'var(--tx-3)' }}>读取中…</p>
        )}
      </section>

      {auth.status === 'anon' ? (
        <section aria-label="AI 对话" className="flex-1 min-h-0">
          <LoginPrompt chart={chart} />
        </section>
      ) : (
        <AiChat
          birthInfo={chart.birthInfo}
          view={view}
          liunianYear={year}
          moment={moment}
          topic={topic}
          pendingQuestion={pendingQuestion}
          remaining={auth.remaining}
          onActiveChange={setChatActive}
        />
      )}
    </div>
  );
}
