'use client';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { BRANCHES, STEMS } from '@/lib/ziwei/constants';
import {
  hourName,
  lunarDayName,
  lunarMonthName,
  momentFromDate,
  nominalAge,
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
import { SCENARIOS, scenarioOf, viewOfScenario, type Scenario } from '@/lib/ziwei/scenario';
import type { ZiweiChart } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';
import FlowPicker from './FlowPicker';
import Modal from './Modal';

export type TimeView = YunxianView;

interface TimeNavProps {
  chart: ZiweiChart;
  view: YunxianView;
  moment: FlowMoment;
  layer: FlowLayer | null;
  onChange: (view: YunxianView, moment: FlowMoment) => void;
}

const SIHUA_COLORS: Record<string, string> = {
  '禄': '#22c55e',
  '权': '#3b82f6',
  '科': '#ca8a04',
  '忌': '#ef4444',
};

const ganzhi = (y: number) => `${STEMS[((y - 4) % 10 + 10) % 10]}${BRANCHES[((y - 4) % 12 + 12) % 12]}`;

/** 当前所选时间的文字（显示在选择按钮上） */
function momentText(chart: ZiweiChart, scenario: Scenario, view: YunxianView, m: FlowMoment, layer: FlowLayer | null): string {
  switch (scenario) {
    case 'daxian': return layer?.title.replace(/^大限\s*/, '') || `${m.year} 年所在大限`;
    case 'liunian': {
      const age = nominalAge(chart, m.year);
      return `${m.year} ${ganzhi(m.year)}${age >= 1 ? ` · 虚岁 ${age}` : ''}`;
    }
    case 'liuyue': return `${m.year} 年${lunarMonthName(m.month, m.leap)}`;
    case 'liuri': return `${m.year} 年${lunarMonthName(m.month, m.leap)}${lunarDayName(m.day)}${view === 'liushi' ? ` ${hourName(m.hour)}` : ''}`;
    default: return '';
  }
}

export default function TimeNav({ chart, view, moment, layer, onChange }: TimeNavProps) {
  const scenario = scenarioOf(view);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mingPalace = layer?.mingBranch != null ? chart.palaces.find(p => p.branch === layer.mingBranch) : undefined;
  const setMoment = (m: FlowMoment) => onChange(view, m);

  return (
    <div className="mb-3">
      {/* 五个场景入口：大字术语、小字大白话 */}
      <div
        role="tablist"
        aria-label="运限"
        className="flex rounded-2xl p-1 gap-1"
        style={{ background: 'var(--t-surface)', border: '1px solid var(--t-border)' }}
      >
        {SCENARIOS.map(s => {
          const active = scenario === s.key;
          return (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => { if (!active) onChange(viewOfScenario(s.key), moment); }}
              className="flex-1 min-w-0 px-1 py-1.5 rounded-lg transition-all duration-200 text-center"
              style={{
                background: active ? 'rgba(212,168,67,0.14)' : 'transparent',
                color: active ? 'var(--t-gold)' : 'var(--t-faint)',
                border: active ? '1px solid rgba(212,168,67,0.3)' : '1px solid transparent',
              }}
            >
              <span className="block text-[13px] font-medium leading-tight">{s.title}</span>
              <span className="block text-[10px] leading-tight opacity-75 truncate">{s.sub}</span>
            </button>
          );
        })}
      </div>

      {/* 时间选择：左右步进 + 点中间弹出快速选择 */}
      {scenario !== 'natal' && (
        <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-1.5 mt-2">
          <div className="inline-flex items-center rounded-full text-[12px]" style={{ border: '1px solid var(--t-border)', background: 'var(--t-surface)' }}>
            <StepButton scenario={scenario} view={view} dir={-1} onClick={() => setMoment(step(chart, scenario, view, moment, -1))} />
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              aria-haspopup="dialog"
              aria-label={`选择时间：${momentText(chart, scenario, view, moment, layer)}`}
              className="px-2 min-w-[7em] text-center tabular-nums underline decoration-dotted underline-offset-4"
              style={{ color: 'var(--t-gold)' }}
            >
              {momentText(chart, scenario, view, moment, layer)} ▾
            </button>
            <StepButton scenario={scenario} view={view} dir={1} onClick={() => setMoment(step(chart, scenario, view, moment, 1))} />
          </div>

          {scenario === 'liunian' && (
            <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer" style={{ color: 'var(--t-faint)' }}>
              <input
                type="checkbox"
                checked={view === 'xiaoxian'}
                onChange={e => onChange(e.target.checked ? 'xiaoxian' : 'liunian', moment)}
              />
              叠加小限
            </label>
          )}
          {scenario === 'liuri' && view === 'liushi' && (
            <>
              <div className="inline-flex items-center rounded-full text-[11px]" style={{ border: '1px solid var(--t-border)' }}>
                <button type="button" aria-label="上一时" onClick={() => setMoment(stepHour(moment, -1))} className="w-6 h-6" style={{ color: 'var(--t-faint)' }}>‹</button>
                <span style={{ color: 'var(--t-gold)' }}>{hourName(moment.hour)}</span>
                <button type="button" aria-label="下一时" onClick={() => setMoment(stepHour(moment, 1))} className="w-6 h-6" style={{ color: 'var(--t-faint)' }}>›</button>
              </div>
              <button type="button" onClick={() => onChange('liuri', moment)} className="text-[11px] px-2 py-0.5 rounded-full" style={{ color: 'var(--t-faint)', border: '1px solid var(--t-border)' }}>
                不选时辰
              </button>
            </>
          )}
          {scenario === 'liuri' && view === 'liuri' && (
            <button type="button" onClick={() => onChange('liushi', { ...moment, hour: momentFromDate().hour })} className="text-[11px] px-2 py-0.5 rounded-full" style={{ color: 'var(--t-faint)', border: '1px solid var(--t-border)' }}>
              选时辰
            </button>
          )}
          <button
            type="button"
            onClick={() => setMoment(momentFromDate())}
            className="text-[11px] px-2 py-0.5 rounded-full"
            style={{ color: 'var(--t-faint)', border: '1px solid var(--t-border)' }}
          >
            回到现在
          </button>
        </div>
      )}

      {scenario !== 'natal' && (
        <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} labelledBy={undefined} label="快速选择时间" width={scenario === 'liuri' ? 560 : 480}>
          <FlowPicker
            chart={chart}
            scenario={scenario}
            view={view}
            moment={moment}
            onPick={(v, m) => { onChange(v, m); setPickerOpen(false); }}
          />
          <div className="px-4 pb-4 flex justify-end">
            <button type="button" onClick={() => setPickerOpen(false)} className="px-3 py-1 rounded-lg text-[12px]" style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}>
              关闭
            </button>
          </div>
        </Modal>
      )}

      {/* 该层命宫与四化 */}
      {layer && (
        <motion.div
          key={`${view}-${layer.title}`}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          data-testid="flow-info"
          className="flex items-center justify-center gap-x-2 gap-y-0.5 mt-1.5 px-1 flex-wrap text-[11px]"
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

/** 左右箭头按场景走一步：大限一步一限、流年一年、流月一月、流日一天 */
function step(chart: ZiweiChart, scenario: Scenario, view: YunxianView, m: FlowMoment, d: number): FlowMoment {
  switch (scenario) {
    case 'daxian': return stepDaXian(chart, m, d);
    case 'liunian': return stepYear(m, d);
    case 'liuyue': return stepMonth(m, d);
    case 'liuri': return stepDay(m, d);
    default: return m;
  }
}

const UNIT: Record<Scenario, string> = { natal: '', daxian: '大限', liunian: '年', liuyue: '月', liuri: '日' };

function StepButton({ scenario, dir, onClick }: { scenario: Scenario; view: YunxianView; dir: 1 | -1; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${dir < 0 ? '上' : '下'}一${UNIT[scenario]}`}
      onClick={onClick}
      className="w-7 h-7 flex items-center justify-center"
      style={{ color: 'var(--t-faint)' }}
    >
      {dir < 0 ? '‹' : '›'}
    </button>
  );
}
