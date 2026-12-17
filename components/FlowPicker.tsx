'use client';
import { useMemo, useState } from 'react';
import { BRANCHES, STEMS } from '@/lib/ziwei/constants';
import {
  hourName,
  lunarDayName,
  lunarMonthName,
  momentFromDate,
  monthsOfYear,
  nominalAge,
  normalizeMoment,
  stepMonth,
  type FlowMoment,
} from '@/lib/ziwei/flow';
import { momentFromSolar, solarOfLunar } from '@/lib/ziwei/timeRefs';
import { getChildhoodYears, getDaXianStartYear, getDaXianIndexForYear } from '@/lib/ziwei/yunxian-context';
import type { Scenario } from '@/lib/ziwei/scenario';
import type { ZiweiChart } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const HOUR_RANGES = ['23–1', '1–3', '3–5', '5–7', '7–9', '9–11', '11–13', '13–15', '15–17', '17–19', '19–21', '21–23'];
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

const ganzhi = (y: number) => `${STEMS[((y - 4) % 10 + 10) % 10]}${BRANCHES[((y - 4) % 12 + 12) % 12]}`;

interface FlowPickerProps {
  chart: ZiweiChart;
  scenario: Exclude<Scenario, 'natal'>;
  view: YunxianView;
  moment: FlowMoment;
  onPick: (view: YunxianView, moment: FlowMoment) => void;
}

/** 快速选择面板：按场景选大限 / 年 / 月 / 日（可带时辰），另可按公历日期跳转。 */
export default function FlowPicker({ chart, scenario, view, moment, onPick }: FlowPickerProps) {
  return (
    <div className="p-4 text-[13px]">
      {scenario === 'daxian' && <DaXianGrid chart={chart} moment={moment} onPick={m => onPick('daxian', m)} />}
      {scenario === 'liunian' && <YearGrid chart={chart} moment={moment} onPick={m => onPick(view === 'xiaoxian' ? 'xiaoxian' : 'liunian', m)} />}
      {scenario === 'liuyue' && <MonthGrid moment={moment} onPick={m => onPick('liuyue', m)} />}
      {scenario === 'liuri' && <DayGrid moment={moment} withHour={view === 'liushi'} onPick={onPick} />}
      <SolarJump onPick={m => onPick('liuri', m)} />
    </div>
  );
}

function Chip({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-2.5 py-1 rounded-full text-[12px] hover:opacity-80"
      style={{ border: '1px solid var(--ac-bdr)', background: 'var(--ac-bg)', color: 'var(--ac)' }}
    >
      {children}
    </button>
  );
}

function Cell({ active, today, disabled, onClick, children, label }: {
  active?: boolean; today?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; label?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
      className="rounded-lg px-1 py-1.5 text-center leading-tight transition-colors disabled:opacity-35"
      style={{
        border: `1px solid ${active ? 'var(--ac)' : today ? 'var(--ac-bdr)' : 'var(--bdr)'}`,
        background: active ? 'var(--ac-bg)' : 'transparent',
        color: active ? 'var(--ac)' : 'var(--tx-1)',
      }}
    >
      {children}
    </button>
  );
}

function Pager({ title, onPrev, onNext, prevLabel, nextLabel }: {
  title: string; onPrev?: () => void; onNext?: () => void; prevLabel: string; nextLabel: string;
}) {
  return (
    <div className="flex items-center justify-between mb-3">
      <button type="button" aria-label={prevLabel} onClick={onPrev} disabled={!onPrev} className="w-8 h-8 rounded-full disabled:opacity-30" style={{ border: '1px solid var(--bdr)' }}>‹</button>
      <h1 className="text-[14px] font-medium" style={{ color: 'var(--tx-1)' }}>{title}</h1>
      <button type="button" aria-label={nextLabel} onClick={onNext} disabled={!onNext} className="w-8 h-8 rounded-full disabled:opacity-30" style={{ border: '1px solid var(--bdr)' }}>›</button>
    </div>
  );
}

function DaXianGrid({ chart, moment, onPick }: { chart: ZiweiChart; moment: FlowMoment; onPick: (m: FlowMoment) => void }) {
  const current = getDaXianIndexForYear(chart, moment.year);
  const childhood = getChildhoodYears(chart);
  const pick = (year: number) => onPick(normalizeMoment({ ...moment, year }));
  return (
    <>
      <h1 className="text-[14px] font-medium mb-3" style={{ color: 'var(--tx-1)' }}>选择大限</h1>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {childhood.length > 0 && (
          <Cell active={current < 0 && moment.year >= childhood[0] && moment.year <= childhood[childhood.length - 1]} onClick={() => pick(childhood[0])}>
            <div>童限</div>
            <div className="text-[11px] opacity-70">{childhood[0]}–{childhood[childhood.length - 1]}</div>
          </Cell>
        )}
        {chart.daXians.map((dx, i) => {
          const start = getDaXianStartYear(chart, i);
          if (start === null || start > MAX_YEAR) return null;
          return (
            <Cell key={i} active={i === current} onClick={() => pick(Math.max(MIN_YEAR, start))}>
              <div>{dx.stemName ?? ''}{BRANCHES[dx.palaceBranch]} · {dx.palaceName.replace(/宫$/, '')}</div>
              <div className="text-[11px] opacity-70">{dx.startAge}–{dx.endAge} 岁 · {start}–{start + dx.endAge - dx.startAge}</div>
            </Cell>
          );
        })}
      </div>
    </>
  );
}

function YearGrid({ chart, moment, onPick }: { chart: ZiweiChart; moment: FlowMoment; onPick: (m: FlowMoment) => void }) {
  const thisYear = momentFromDate().year;
  const [start, setStart] = useState(() => Math.max(MIN_YEAR, Math.min(MAX_YEAR - 11, moment.year - 4)));
  const pick = (year: number) => onPick(normalizeMoment({ ...moment, year }));
  const idx = getDaXianIndexForYear(chart, thisYear);
  const dxStart = idx >= 0 ? getDaXianStartYear(chart, idx) : null;
  return (
    <>
      <Pager
        title={`${start}–${start + 11}`}
        prevLabel="前 12 年"
        nextLabel="后 12 年"
        onPrev={start > MIN_YEAR ? () => setStart(Math.max(MIN_YEAR, start - 12)) : undefined}
        onNext={start + 11 < MAX_YEAR ? () => setStart(Math.min(MAX_YEAR - 11, start + 12)) : undefined}
      />
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {Array.from({ length: 12 }, (_, i) => start + i).map(y => {
          const age = nominalAge(chart, y);
          return (
            <Cell key={y} active={y === moment.year} today={y === thisYear} onClick={() => pick(y)} label={`${y} 年`}>
              <div className="tabular-nums">{y}</div>
              <div className="text-[11px] opacity-70">{ganzhi(y)} · {age >= 1 ? `${age} 岁` : '未出生'}</div>
            </Cell>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <Chip onClick={() => pick(thisYear)}>今年</Chip>
        <Chip onClick={() => pick(thisYear + 1)}>明年</Chip>
        {dxStart !== null && <Chip onClick={() => setStart(Math.max(MIN_YEAR, Math.min(MAX_YEAR - 11, dxStart)))}>本大限 {dxStart}–{dxStart + 9}</Chip>}
      </div>
    </>
  );
}

const md = (s: { month: number; day: number } | null) => (s ? `${s.month}/${s.day}` : '');

function MonthGrid({ moment, onPick }: { moment: FlowMoment; onPick: (m: FlowMoment) => void }) {
  const [year, setYear] = useState(moment.year);
  const months = useMemo(() => monthsOfYear(year), [year]);
  const now = momentFromDate();
  const pick = (month: number, leap: boolean) => onPick(normalizeMoment({ ...moment, year, month, leap }));
  return (
    <>
      <Pager
        title={`${year} 年（${ganzhi(year)}）`}
        prevLabel="上一年"
        nextLabel="下一年"
        onPrev={year > MIN_YEAR ? () => setYear(year - 1) : undefined}
        onNext={year < MAX_YEAR ? () => setYear(year + 1) : undefined}
      />
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {months.map(x => (
          <Cell
            key={`${x.month}${x.leap}`}
            active={year === moment.year && x.month === moment.month && x.leap === moment.leap}
            today={year === now.year && x.month === now.month && x.leap === now.leap}
            onClick={() => pick(x.month, x.leap)}
          >
            <div>{lunarMonthName(x.month, x.leap)}</div>
            <div className="text-[11px] opacity-70 tabular-nums">
              {md(solarOfLunar(year, x.month, x.leap, 1))}–{md(solarOfLunar(year, x.month, x.leap, x.days))}
            </div>
          </Cell>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <Chip onClick={() => onPick(normalizeMoment({ ...moment, year: now.year, month: now.month, leap: now.leap }))}>本月</Chip>
        <Chip onClick={() => onPick(stepMonth({ ...now, day: 1, hour: moment.hour }, 1))}>下月</Chip>
      </div>
    </>
  );
}

function DayGrid({ moment, withHour, onPick }: {
  moment: FlowMoment; withHour: boolean; onPick: (view: YunxianView, m: FlowMoment) => void;
}) {
  const [cursor, setCursor] = useState<FlowMoment>({ ...moment, day: 1 });
  const [day, setDay] = useState(moment.day);
  const [sameMonth, setSameMonth] = useState(true);
  const info = monthsOfYear(cursor.year).find(x => x.month === cursor.month && x.leap === cursor.leap);
  const days = info?.days ?? 30;
  const first = solarOfLunar(cursor.year, cursor.month, cursor.leap, 1);
  const lead = first ? new Date(first.year, first.month - 1, first.day).getDay() : 0;
  const now = momentFromDate();
  const isNowMonth = cursor.year === now.year && cursor.month === now.month && cursor.leap === now.leap;
  const selected = sameMonth ? day : null;
  const go = (delta: number) => { setCursor(stepMonth(cursor, delta)); setSameMonth(false); };
  const choose = (d: number, hour: number | null) =>
    onPick(hour === null ? 'liuri' : 'liushi', { ...cursor, day: d, hour: hour ?? moment.hour });

  return (
    <>
      <Pager
        title={`${cursor.year} 年${lunarMonthName(cursor.month, cursor.leap)}${first ? `（公历 ${first.month}/${first.day} 起）` : ''}`}
        prevLabel="上一月"
        nextLabel="下一月"
        onPrev={cursor.year > MIN_YEAR || cursor.month > 1 ? () => go(-1) : undefined}
        onNext={cursor.year < MAX_YEAR || cursor.month < 12 ? () => go(1) : undefined}
      />
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] mb-1" style={{ color: 'var(--tx-3)' }}>
        {WEEK.map(w => <div key={w}>{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => i + 1).map(d => {
          const s = solarOfLunar(cursor.year, cursor.month, cursor.leap, d);
          return (
            <Cell
              key={d}
              active={selected === d}
              today={isNowMonth && now.day === d}
              onClick={() => { setDay(d); setSameMonth(true); if (!withHour) choose(d, null); }}
              label={`${lunarDayName(d)}，公历 ${md(s)}`}
            >
              <div className="text-[12px]">{lunarDayName(d)}</div>
              <div className="text-[10px] opacity-60 tabular-nums">{md(s)}</div>
            </Cell>
          );
        })}
      </div>
      <div className="mt-3">
        <div className="text-[12px] mb-1.5" style={{ color: 'var(--tx-3)' }}>时辰（可不选；选了即看流时）</div>
        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
          {Array.from({ length: 12 }, (_, h) => (
            <Cell
              key={h}
              active={withHour && sameMonth && moment.hour === h && moment.day === day}
              onClick={() => choose(selected ?? (isNowMonth ? now.day : 1), h)}
              label={`${hourName(h)}（${HOUR_RANGES[h]} 点）`}
            >
              <div className="text-[12px]">{BRANCHES[h]}</div>
              <div className="text-[9px] opacity-60">{HOUR_RANGES[h]}</div>
            </Cell>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <Chip onClick={() => onPick('liuri', { ...now, hour: moment.hour })}>今天</Chip>
          <Chip onClick={() => onPick('liuri', { ...momentFromDate(new Date(Date.now() + 86400000)), hour: moment.hour })}>明天</Chip>
          {withHour && selected !== null && <Chip onClick={() => choose(selected, null)}>不选时辰</Chip>}
        </div>
      </div>
    </>
  );
}

function SolarJump({ onPick }: { onPick: (m: FlowMoment) => void }) {
  const [value, setValue] = useState('');
  const submit = () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return;
    const y = Number(m[1]);
    if (y < MIN_YEAR || y > MAX_YEAR) return;
    onPick(momentFromSolar(y, Number(m[2]), Number(m[3])));
  };
  return (
    <form
      className="flex items-center gap-2 mt-4 pt-3"
      style={{ borderTop: '1px solid var(--bdr)' }}
      onSubmit={e => { e.preventDefault(); submit(); }}
    >
      <label className="text-[12px] shrink-0" style={{ color: 'var(--tx-2)' }} htmlFor="solar-jump">按公历日期跳转</label>
      <input
        id="solar-jump"
        type="date"
        min={`${MIN_YEAR}-02-01`}
        max={`${MAX_YEAR}-12-31`}
        value={value}
        onChange={e => setValue(e.target.value)}
        className="flex-1 min-w-0 rounded-lg px-2 py-1 text-[12px]"
        style={{ border: '1px solid var(--bdr)', background: 'transparent', color: 'var(--tx-1)' }}
      />
      <button type="submit" disabled={!value} className="px-3 py-1 rounded-lg text-[12px] disabled:opacity-40" style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}>
        跳到这天
      </button>
    </form>
  );
}
