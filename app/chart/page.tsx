'use client';
import { useEffect, useState } from 'react';
import BirthForm from '@/components/BirthForm';
import { ZodiacRing } from '@/components/ZiweiDecor';
import ChartBoard from '@/components/ChartBoard';
import InsightPanel from '@/components/InsightPanel';
import { takePendingBirth } from '@/lib/client/pendingBirth';
import { generateChart, type LunarMonthPolicy } from '@/lib/ziwei/algorithm';
import type { BirthInfo, ZiweiChart, Palace } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';
import { momentFromDate, type FlowMoment } from '@/lib/ziwei/flow';
import { SavedChartChips, SavedChartsBar } from '@/components/SavedCharts';
import { useSavedCharts, type SavedChart } from '@/lib/client/savedCharts';
import { useAuthState } from '@/lib/client/useAuthState';

/**
 * 登录回来：恢复登录前暂存的那张盘（按它原来的闰月口径重新起盘），读出即删。
 * 只在未起盘（表单）时挂载，挂载时读一次。
 */
function RestorePendingChart({ onRestore }: { onRestore: (chart: ZiweiChart) => void }) {
  useEffect(() => {
    const pending = takePendingBirth();
    if (pending?.kind !== 'chart') return;
    const birthInfo = pending.birthInfo as BirthInfo & { leapMonthPolicy?: LunarMonthPolicy };
    try {
      onRestore(generateChart(birthInfo, { leapMonth: birthInfo.leapMonthPolicy }));
    } catch { /* 暂存内容损坏：留在表单页 */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * 命盘页：用排盘引擎 generateChart() 起盘，左侧命盘（本命 / 大限 / 小限 / 流年 / 流月 / 流日 / 流时切换），
 * 右侧命盘分析（数据集）与 AI 对话。本站为小范围内部试用：排盘公开，
 * 命盘分析与 AI 对话需登录且在白名单内。
 */
export default function ChartPage() {
  const [chart, setChart] = useState<ZiweiChart | null>(null);
  const [selectedPalace, setSelectedPalace] = useState<Palace | null>(null);
  // 命盘的运限层与时刻：默认「流年 · 今年」
  const [time, setTime] = useState<{ view: YunxianView; moment: FlowMoment }>(
    () => ({ view: 'liunian', moment: momentFromDate() }),
  );
  const auth = useAuthState();
  const saved = useSavedCharts(auth.status === 'user');
  const openChart = (c: ZiweiChart) => {
    setChart(c);
    setSelectedPalace(null);
    setTime({ view: 'liunian', moment: momentFromDate() });
  };
  const openSaved = (c: SavedChart) => {
    try {
      openChart(generateChart({ ...c.birth, name: c.label }, { leapMonth: c.birth.leapMonthPolicy }));
    } catch { /* 存的出生信息无法起盘：留在原页 */ }
  };

  // ── 未起盘：展示出生信息表单 ──
  if (!chart) {
    return (
      // 外层裁掉底图超出视口的部分，避免出现横向滚动条
      <div style={{ overflowX: 'clip' }}>
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 20px', position: 'relative' }}>
        {/* 十二地支星盘底图：纯装饰，压在标题右侧、卡片后方 */}
        <div aria-hidden="true" className="hidden sm:block" style={{ position: 'absolute', top: -70, right: -230, zIndex: 0, opacity: 0.16, pointerEvents: 'none' }}>
          <ZodiacRing size={560} />
        </div>
        <div aria-hidden="true" className="hidden sm:block" style={{ position: 'absolute', bottom: 40, left: -260, zIndex: 0, opacity: 0.1, pointerEvents: 'none' }}>
          <ZodiacRing size={420} />
        </div>
        <RestorePendingChart onRestore={openChart} />
        <h1 style={{ position: 'relative', fontSize: 28, fontWeight: 700, marginBottom: 8 }}>紫微斗数排盘</h1>
        <p style={{ position: 'relative', color: 'var(--tx-3)', marginBottom: 32, fontSize: 14, lineHeight: 1.7 }}>
          输入出生年月日时，即时生成命盘。
          <br />
          （本站为小范围内部试用：排盘对所有人开放，命盘分析与 AI 解读仅限受邀用户登录后使用。）
        </p>
        <div style={{ position: 'relative' }}>
          <SavedChartChips store={saved} onOpen={openSaved} />
          <BirthForm onSubmit={(info: BirthInfo) => openChart(generateChart(info))} />
        </div>
      </main>
      </div>
    );
  }

  // ── 已起盘：命盘 + 解读 ──
  return (
    <main style={{ maxWidth: 1360, margin: '0 auto', padding: '24px 16px' }}>
      <div className="flex items-center gap-3 flex-wrap" style={{ marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => { setChart(null); setSelectedPalace(null); }}
          style={{
            padding: '6px 14px', cursor: 'pointer',
            border: '1px solid #ccc', borderRadius: 8, background: 'transparent',
          }}
        >
          ← 重新起盘
        </button>
        {auth.status === 'user' && <SavedChartsBar store={saved} chart={chart} onOpen={openSaved} />}
      </div>

      <div
        className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,540px)] items-start lg:items-stretch"
        style={{ gap: 20, marginTop: 16 }}
      >
        <ChartBoard
          chart={chart}
          onPalaceSelect={setSelectedPalace}
          view={time.view}
          moment={time.moment}
          onTimeChange={(view, moment) => setTime({ view, moment })}
        />
        {/* 桌面端：面板绝对定位填满这一格，高度跟随左侧命盘 */}
        <div className="relative min-w-0">
          <InsightPanel
            chart={chart}
            selectedPalace={selectedPalace}
            view={time.view}
            moment={time.moment}
            onTimeChange={(view, moment) => setTime({ view, moment })}
          />
        </div>
      </div>
    </main>
  );
}
