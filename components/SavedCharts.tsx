'use client';
import { useId, useState } from 'react';
import Modal from './Modal';
import { LABEL_MAX, sameBirth, SaveError, toSavedBirth, type SavedBirth, type SavedChart, type useSavedCharts } from '@/lib/client/savedCharts';
import { BRANCHES } from '@/lib/ziwei/constants';
import type { ZiweiChart } from '@/lib/ziwei/types';

type Store = ReturnType<typeof useSavedCharts>;

/** 出生信息一行摘要：公历日期、钟点或时辰、性别 */
export function birthSummary(b: SavedBirth): string {
  const o = b.origInput;
  const date = o ? `${o.year}-${o.month}-${o.day} ${String(o.clockHour).padStart(2, '0')}:${String(o.clockMinute).padStart(2, '0')}` : `${b.year}-${b.month}-${b.day} ${BRANCHES[b.hour]}时`;
  return `${date} · ${b.gender === 'male' ? '男' : '女'}${b.city ? ` · ${b.city}` : ''}`;
}

const btn = 'px-3 py-1.5 rounded-lg text-[13px]';
const accent = { background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' };
const plain = { border: '1px solid var(--bdr)', color: 'var(--tx-2)' };

/** 未起盘时表单上方的快捷按钮 */
export function SavedChartChips({ store, onOpen }: { store: Store; onOpen: (c: SavedChart) => void }) {
  if (!store.charts.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-5" aria-label="我的命盘">
      <span className="text-[13px]" style={{ color: 'var(--tx-3)' }}>我的命盘：</span>
      {store.charts.map(c => (
        <button key={c.id} type="button" onClick={() => onOpen(c)} className="px-3 py-1.5 rounded-full text-[13px]" style={c.isSelf ? accent : plain} title={birthSummary(c.birth)}>
          {c.isSelf ? '★ ' : ''}{c.label}
        </button>
      ))}
    </div>
  );
}

/** 排盘页顶部：「我的命盘」列表与「保存这张盘」 */
export function SavedChartsBar({ store, chart, onOpen }: { store: Store; chart: ZiweiChart; onOpen: (c: SavedChart) => void }) {
  const [listOpen, setListOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const current = toSavedBirth(chart.birthInfo);
  const saved = store.charts.find(c => sameBirth(c.birth, current));

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button type="button" onClick={() => setListOpen(true)} aria-haspopup="dialog" className={btn} style={plain}>
        我的命盘{store.charts.length ? `（${store.charts.length}）` : ''} ▾
      </button>
      {saved ? (
        <span className="text-[12px]" style={{ color: 'var(--tx-3)' }}>已保存为「{saved.label}」{saved.isSelf ? ' · 我的本命盘' : ''}</span>
      ) : (
        <button type="button" onClick={() => setSaveOpen(true)} aria-haspopup="dialog" className={btn} style={accent}>
          ☆ 保存这张盘
        </button>
      )}
      <ListDialog open={listOpen} onClose={() => setListOpen(false)} store={store} onOpen={c => { onOpen(c); setListOpen(false); }} />
      <SaveDialog open={saveOpen} onClose={() => setSaveOpen(false)} store={store} birth={current} defaultLabel={chart.birthInfo.name ?? ''} />
    </div>
  );
}

function ListDialog({ open, onClose, store, onOpen }: { open: boolean; onClose: () => void; store: Store; onOpen: (c: SavedChart) => void }) {
  const titleId = useId();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setError('');
    try { await fn(); } catch (e) { setError(e instanceof SaveError ? e.message : '操作失败，请稍后重试'); }
  };
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} width={520}>
      <div className="p-5">
        <h1 id={titleId} className="text-[16px] font-semibold mb-1" style={{ color: 'var(--tx-1)' }}>我的命盘</h1>
        <p className="text-[12px] mb-4" style={{ color: 'var(--tx-3)' }}>
          1 张我的本命盘 + 最多 {store.maxOther} 张常用盘（已用 {store.others} 张）。删除后不可恢复。
        </p>
        {!store.charts.length && <p className="text-[13px]" style={{ color: 'var(--tx-2)' }}>还没有保存的命盘。排好盘后点「保存这张盘」。</p>}
        <ul className="space-y-2">
          {store.charts.map(c => (
            <li key={c.id} className="rounded-lg px-3 py-2.5" style={{ border: `1px solid ${c.isSelf ? 'var(--ac-bdr)' : 'var(--bdr)'}` }}>
              {editing === c.id ? (
                <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void run(async () => { await store.update(c.id, { label }); setEditing(null); }); }}>
                  <input aria-label="称呼" value={label} maxLength={LABEL_MAX} onChange={e => setLabel(e.target.value)} autoFocus className="flex-1 min-w-0 rounded-md px-2 py-1 text-[13px]" style={{ border: '1px solid var(--bdr)', background: 'transparent', color: 'var(--tx-1)' }} />
                  <button type="submit" className={btn} style={accent}>保存</button>
                  <button type="button" onClick={() => setEditing(null)} className={btn} style={plain}>取消</button>
                </form>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-medium" style={{ color: 'var(--tx-1)' }}>{c.isSelf ? '★ ' : ''}{c.label}{c.isSelf && <span className="ml-1.5 text-[11px]" style={{ color: 'var(--ac)' }}>我的本命盘</span>}</div>
                    <div className="text-[12px]" style={{ color: 'var(--tx-3)' }}>{birthSummary(c.birth)}</div>
                  </div>
                  <button type="button" onClick={() => onOpen(c)} className={btn} style={accent}>打开</button>
                  <button type="button" onClick={() => { setEditing(c.id); setLabel(c.label); }} className={btn} style={plain}>改称呼</button>
                  {!c.isSelf && <button type="button" onClick={() => void run(() => store.update(c.id, { isSelf: true }))} className={btn} style={plain}>设为本命</button>}
                  {confirmDelete === c.id ? (
                    <>
                      <button type="button" autoFocus onClick={() => setConfirmDelete(null)} className={btn} style={plain}>取消</button>
                      <button type="button" onClick={() => void run(async () => { await store.remove(c.id); setConfirmDelete(null); })} className={btn} style={{ border: '1px solid var(--ji)', color: 'var(--ji)' }}>确认删除</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelete(c.id)} className={btn} style={plain}>删除</button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="mt-3 text-[13px]" style={{ color: 'var(--ji)' }}>{error}</p>}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className={btn} style={plain}>关闭</button>
        </div>
      </div>
    </Modal>
  );
}

function SaveDialog({ open, onClose, store, birth, defaultLabel }: {
  open: boolean; onClose: () => void; store: Store; birth: SavedBirth; defaultLabel: string;
}) {
  const titleId = useId();
  const hasSelf = store.charts.some(c => c.isSelf);
  const [label, setLabel] = useState(defaultLabel.slice(0, LABEL_MAX) || (hasSelf ? '' : '我'));
  const [isSelf, setIsSelf] = useState(!hasSelf);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const full = !isSelf && store.others >= store.maxOther;

  const submit = async () => {
    setError('');
    if (!label.trim()) { setError('请填写称呼'); return; }
    if (!store.consented && !consent) { setError('请先勾选同意保存'); return; }
    setBusy(true);
    try {
      await store.create({ label: label.trim(), birth, isSelf, consent: store.consented || consent });
      onClose();
    } catch (e) {
      setError(e instanceof SaveError ? e.message : '保存失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} width={460}>
      <form className="p-5 space-y-4 text-[13px]" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <h1 id={titleId} className="text-[16px] font-semibold" style={{ color: 'var(--tx-1)' }}>保存这张盘</h1>
        <p style={{ color: 'var(--tx-3)' }}>{birthSummary(birth)}</p>
        <label className="block">
          <span className="block mb-1" style={{ color: 'var(--tx-2)' }}>称呼（{LABEL_MAX} 字以内，如「我」「妈妈」「客户 A」，请勿填真实全名）</span>
          <input value={label} maxLength={LABEL_MAX} onChange={e => setLabel(e.target.value)} autoFocus className="w-full rounded-lg px-3 py-2" style={{ border: '1px solid var(--bdr)', background: 'transparent', color: 'var(--tx-1)' }} />
        </label>
        <fieldset className="space-y-1.5">
          <legend className="mb-1" style={{ color: 'var(--tx-2)' }}>保存为</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="kind" checked={isSelf} onChange={() => setIsSelf(true)} />
            我的本命盘{hasSelf && <span style={{ color: 'var(--tx-3)' }}>（会替换现有的本命盘）</span>}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="kind" checked={!isSelf} onChange={() => setIsSelf(false)} />
            常用盘<span style={{ color: 'var(--tx-3)' }}>（已用 {store.others}/{store.maxOther}）</span>
          </label>
        </fieldset>
        {!store.consented && (
          <label className="flex items-start gap-2 rounded-lg p-3" style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}>
            <input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); setError(''); }} className="mt-1" />
            <span>
              我同意本站在服务器上保存这张盘的称呼与排盘所需的出生信息（公历出生日期与时间、性别、闰月口径、出生省市），
              仅用于我下次直接打开；我可随时删除，账号停用时一并删除。详见<a href="/privacy" target="_blank" className="underline" style={{ color: 'var(--ac)' }}>隐私条款</a>。
            </span>
          </label>
        )}
        {full && <p style={{ color: 'var(--ji)' }}>常用盘已满 {store.maxOther} 张，请先在「我的命盘」里删除一张。</p>}
        {/* 提示位置常驻（无提示时不可见），出现提示时按钮不移位 */}
        <p role="alert" className="min-h-[1.5em]" style={{ color: 'var(--ji)', visibility: error ? 'visible' : 'hidden' }}>{error}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btn} style={plain}>取消</button>
          <button type="submit" disabled={busy || full} className={`${btn} disabled:opacity-40`} style={accent}>{busy ? '保存中…' : '保存'}</button>
        </div>
      </form>
    </Modal>
  );
}
