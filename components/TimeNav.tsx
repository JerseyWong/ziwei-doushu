'use client';
import { motion } from 'framer-motion';
import { BRANCHES } from '@/lib/ziwei/constants';
import {
  hourName,
  lunarDayName,
  lunarMonthName,
  stemName,
  stepDaXian,
  stepDay,
  stepHour,
  stepMonth,
  stepYear,
  VIEW_MING_LABEL,
  type FlowLayer,
  type FlowMoment,
} from '@/lib/ziwei/flow';
import type { ZiweiChart } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';

export type TimeView = YunxianView;

interface TimeNavProps {
  chart: ZiweiChart;
  view: YunxianView;
  moment: FlowMoment;
  layer: FlowLayer | null;
  onViewChange: (view: YunxianView) => void;
  onMomentChange: (moment: FlowMoment) => void;
  /** 回到此刻 */
  onNow: () => void;
}

const TABS: { view: YunxianView; label: string }[] = [
  { view: 'mingpan', label: '本命' },
  { view: 'daxian', label: '大限' },
  { view: 'xiaoxian', label: '小限' },
  { view: 'liunian', label: '流年' },
  { view: 'liuyue', label: '流月' },
  { view: 'liuri', label: '流日' },
  { view: 'liushi', label: '流时' },
];

const SIHUA_COLORS: Record<string, string> = {
  '禄': '#22c55e',
  '权': '#3b82f6',
  '科': '#ca8a04',
  '忌': '#ef4444',
};

/** 各档需要哪几个步进器 */
const LEVEL: Record<YunxianView, number> = {
  mingpan: 0, daxian: 0, xiaoxian: 1, liunian: 1, liuyue: 2, liuri: 3, liushi: 4,
};

export default function TimeNav({ chart, view, moment, layer, onViewChange, onMomentChange, onNow }: TimeNavProps) {
  const level = LEVEL[view];
  const mingPalace = layer?.mingBranch != null ? chart.palaces.find(p => p.branch === layer.mingBranch) : undefined;

  return (
    <div className="mb-3">
      {/* 档位 */}
      <div
        role="tablist"
        aria-label="运限"
        className="flex rounded-xl p-1 gap-1"
        style={{ background: 'var(--t-surface)', border: '1px solid var(--t-border)' }}
      >
        {TABS.map(t => (
          <button
            key={t.view}
            type="button"
            role="tab"
            aria-selected={view === t.view}
            onClick={() => onViewChange(t.view)}
            className="flex-1 min-w-0 py-1.5 text-[11px] font-medium rounded-lg transition-all duration-200 whitespace-nowrap"
            style={{
              background: view === t.view ? 'rgba(212,168,67,0.14)' : 'transparent',
              color: view === t.view ? 'var(--t-gold)' : 'var(--t-faint)',
              border: view === t.view ? '1px solid rgba(212,168,67,0.3)' : '1px solid transparent',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 时间步进器 */}
      {view !== 'mingpan' && (
        <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-1 mt-1.5">
          {view === 'daxian' && (
            <Stepper
              label="大限"
              value={layer?.title.replace(/^大限\s*/, '') ?? ''}
              onPrev={() => onMomentChange(stepDaXian(chart, moment, -1))}
              onNext={() => onMomentChange(stepDaXian(chart, moment, 1))}
            />
          )}
          {level >= 1 && (
            <Stepper
              label="年"
              value={`${moment.year}`}
              onPrev={() => onMomentChange(stepYear(moment, -1))}
              onNext={() => onMomentChange(stepYear(moment, 1))}
            />
          )}
          {level >= 2 && (
            <Stepper
              label="月"
              value={lunarMonthName(moment.month, moment.leap)}
              onPrev={() => onMomentChange(stepMonth(moment, -1))}
              onNext={() => onMomentChange(stepMonth(moment, 1))}
            />
          )}
          {level >= 3 && (
            <Stepper
              label="日"
              value={lunarDayName(moment.day)}
              onPrev={() => onMomentChange(stepDay(moment, -1))}
              onNext={() => onMomentChange(stepDay(moment, 1))}
            />
          )}
          {level >= 4 && (
            <Stepper
              label="时"
              value={hourName(moment.hour)}
              onPrev={() => onMomentChange(stepHour(moment, -1))}
              onNext={() => onMomentChange(stepHour(moment, 1))}
            />
          )}
          <button
            type="button"
            onClick={onNow}
            className="text-[10px] px-2 py-0.5 rounded-full"
            style={{ color: 'var(--t-faint)', border: '1px solid var(--t-border)' }}
          >
            回到现在
          </button>
        </div>
      )}

      {/* 该层命宫与四化 */}
      {layer && (
        <motion.div
          key={`${view}-${layer.title}`}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          data-testid="flow-info"
          className="flex items-center justify-center gap-x-2 gap-y-0.5 mt-1.5 px-1 flex-wrap text-[10px]"
        >
          <span style={{ color: 'var(--t-faint)' }}>{layer.title}</span>
          {layer.mingBranch === null ? (
            <span style={{ color: 'var(--t-faint)' }}>· 尚未出生，无此运限</span>
          ) : (
            <>
              <span style={{ color: 'var(--t-gold)' }}>
                · {VIEW_MING_LABEL[layer.view]}在{BRANCHES[layer.mingBranch]}宫{mingPalace ? `（本命${mingPalace.name.endsWith('宫') ? mingPalace.name : `${mingPalace.name}宫`}）` : ''}
              </span>
              {layer.stemIndex !== null && (
                <span style={{ color: 'var(--t-faint)' }}>· {stemName(layer.stemIndex)}干四化：</span>
              )}
              {(['禄', '权', '科', '忌'] as const).map(sh => {
                const star = Object.keys(layer.overlay).find(k => layer.overlay[k] === sh);
                if (!star) return null;
                return (
                  <span key={sh} className="font-medium" style={{ color: SIHUA_COLORS[sh] }}>
                    {star}化{sh}
                  </span>
                );
              })}
            </>
          )}
        </motion.div>
      )}
    </div>
  );
}

function Stepper({ label, value, onPrev, onNext }: { label: string; value: string; onPrev: () => void; onNext: () => void }) {
  return (
    <div
      className="inline-flex items-center rounded-full text-[11px]"
      style={{ border: '1px solid var(--t-border)', background: 'var(--t-surface)' }}
    >
      <button type="button" aria-label={`上一${label}`} onClick={onPrev} className="w-6 h-6 flex items-center justify-center" style={{ color: 'var(--t-faint)' }}>‹</button>
      <span className="min-w-[3.5em] text-center tabular-nums" style={{ color: 'var(--t-gold)' }}>{value}</span>
      <button type="button" aria-label={`下一${label}`} onClick={onNext} className="w-6 h-6 flex items-center justify-center" style={{ color: 'var(--t-faint)' }}>›</button>
    </div>
  );
}
