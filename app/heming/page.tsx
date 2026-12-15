'use client';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import BirthForm, { type BirthFormState } from '@/components/BirthForm';
import { formToBirthInfo } from '@/lib/ziwei/share';
import { generateChart as buildChart, type LunarMonthPolicy } from '@/lib/ziwei/algorithm';
import type { BirthInfo, ZiweiChart } from '@/lib/ziwei/types';
import { useTheme } from '@/components/ThemeProvider';
import { AiContent } from '@/components/AiContent';
import { readSse } from '@/lib/client/sse';
import { savePendingBirth, takePendingBirth } from '@/lib/client/pendingBirth';
import { refreshQuota } from '@/lib/client/useAuthState';

const HEMING_LOGIN_URL = '/login?callbackUrl=/heming';
const MAX_QUESTION = 500;

type Notice = { text: string; login?: boolean };
type LeapInfo = BirthInfo & { leapMonthPolicy?: LunarMonthPolicy };

/** 登录前暂存的出生信息 → 表单初值（有 origInput 时用用户原始输入的钟点） */
function birthToForm(b: BirthInfo): Partial<BirthFormState> {
  const o = b.origInput;
  return {
    name: b.name ?? '',
    year: String(o?.year ?? b.year),
    month: String(o?.month ?? b.month),
    day: String(o?.day ?? b.day),
    unknownTime: !o,
    clockHour: String(o?.clockHour ?? 8),
    clockMinute: String(o?.clockMinute ?? 0),
    province: b.province ?? '',
    city: b.city ?? '',
    longitude: b.longitude ?? 120,
    gender: b.gender,
  };
}

export default function HemingPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // ─── 双方命盘状态 ─────────────────────────────────────────
  const [chartA, setChartA] = useState<ZiweiChart | null>(null);
  const [chartB, setChartB] = useState<ZiweiChart | null>(null);
  // 双方表单状态由 BirthForm onFormSave 同步到此处，统一按钮触发起盘
  const [formA, setFormA] = useState<BirthFormState | null>(null);
  const [formB, setFormB] = useState<BirthFormState | null>(null);

  // ─── AI 合盘分析状态 ─────────────────────────────────────
  const [analysis, setAnalysis] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [question, setQuestion] = useState('');
  const [analysisError, setAnalysisError] = useState(false);
  // 开源版不含 /api/heming：接口 404 时单独说明，而不是让用户反复重试
  const [apiMissing, setApiMissing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const analysisRef = useRef<HTMLDivElement>(null);
  const analyzingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  // 登录回来：恢复暂存的双方表单（BirthForm 只在挂载时读初值，故用 key 重挂载）
  const [restored, setRestored] = useState<{ a: Partial<BirthFormState>; b: Partial<BirthFormState> } | null>(null);
  const [restoreKey, setRestoreKey] = useState(0);

  // 离开页面时中止进行中的请求，服务器据此退还次数并解锁
  useEffect(() => () => abortRef.current?.abort(), []);

  // 挂载时读一次暂存：恢复两份表单并按原闰月口径起盘（不自动发 AI）
  useEffect(() => {
    const pending = takePendingBirth();
    if (pending?.kind !== 'heming') return;
    try {
      const a = pending.a as LeapInfo;
      const b = pending.b as LeapInfo;
      setChartA(buildChart(a, { leapMonth: a.leapMonthPolicy }));
      setChartB(buildChart(b, { leapMonth: b.leapMonthPolicy }));
      setRestored({ a: birthToForm(a), b: birthToForm(b) });
      setRestoreKey(k => k + 1);
      if (typeof pending.question === 'string') setQuestion(pending.question.slice(0, MAX_QUESTION));
    } catch { /* 暂存内容损坏：留在空表单 */ }
  }, []);

  // ─── 起盘（单次调用，返回 chart 给统一流程使用）──────────
  // 开源版不含后端 /api/generate：直接用本仓库的排盘引擎在浏览器里起盘
  const generateChart = useCallback(async (info: BirthInfo): Promise<ZiweiChart | null> => {
    try {
      return buildChart(info);
    } catch {
      return null;
    }
  }, []);

  // 表单是否填齐
  const isFormReady = (f: BirthFormState | null): boolean =>
    !!(f && f.year && f.month && f.day && f.gender && (f.unknownTime || (f.clockHour !== '' && f.clockMinute !== '')));

  // ─── 统一入口：起盘 + 合盘分析 ─────────────────────────────
  const noticeFor = (status: number, reason: unknown): Notice => {
    if (status === 401) return { text: '登录后才能使用合盘分析', login: true };
    if (status === 429 && reason === 'user_limit') return { text: '今日次数已用完，北京时间 0 点恢复' };
    if (status === 429 && reason === 'global_limit') return { text: '今天的试用名额已满，请明天再来' };
    if (status === 409) return { text: '上一条还在回答中' };
    if (status === 400) return { text: `提问内容不符合要求（不超过 ${MAX_QUESTION} 字）` };
    return { text: '请求失败，请稍后重试' };
  };

  const runAnalysis = useCallback(async (q?: string) => {
    setFormError(null);
    if (analyzingRef.current) { setNotice({ text: '上一条还在回答中' }); return; }
    if (!isFormReady(formA) || !isFormReady(formB)) {
      setFormError('请先填写双方完整出生信息');
      return;
    }
    analyzingRef.current = true;
    setAnalyzing(true);
    setAnalysisError(false);
    setNotice(null);
    setInterrupted(false);
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      // 每次按当前表单起盘，避免编辑出生信息后复用旧盘。
      const [cA, cB] = await Promise.all([
        generateChart(formToBirthInfo(formA!)),
        generateChart(formToBirthInfo(formB!)),
      ]);
      if (!cA || !cB) {
        setAnalysisError(true);
        return;
      }
      setChartA(cA);
      setChartB(cB);

      // 只传出生信息（原样用 chart.birthInfo，带显式闰月口径），盘由服务器重新起
      let res: Response | null = null;
      try {
        res = await fetch('/api/heming', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ birthInfoA: cA.birthInfo, birthInfoB: cB.birthInfo, question: q ?? undefined }),
          signal: ctrl.signal,
        });
      } catch {
        res = null;
      }
      if (ctrl.signal.aborted) return;
      if (!res) { setNotice({ text: '网络异常，请稍后重试' }); return; }
      if (res.status === 404) { setApiMissing(true); setAnalysisError(true); return; }
      if (!res.ok || !res.body) {
        const reason = await res.json().then(b => b?.reason, () => undefined);
        if (res.status === 401) {
          savePendingBirth({ kind: 'heming', a: cA.birthInfo, b: cB.birthInfo, question: q });
        }
        setNotice(noticeFor(res.status, reason));
        return;
      }

      setAnalysis('');
      let text = '';
      const outcome = await readSse(res.body, t => {
        text += t;
        setAnalysis(text);
      });
      if (ctrl.signal.aborted) return;
      if (outcome === 'interrupted') setInterrupted(true);
      refreshQuota();
      // scroll to analysis
      setTimeout(() => analysisRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
    } catch {
      if (!ctrl.signal.aborted) setAnalysisError(true);
    } finally {
      analyzingRef.current = false;
      if (abortRef.current === ctrl) abortRef.current = null;
      if (!ctrl.signal.aborted) setAnalyzing(false);
    }
  }, [formA, formB, generateChart]);

  const cardStyle = {
    background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.9)',
    border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(200,160,60,0.2)'}`,
    borderRadius: '16px',
    padding: '24px',
  };

  const labelStyle = {
    fontSize: '10px', letterSpacing: '0.4em', color: 'var(--ac)', opacity: 0.7,
    marginBottom: '16px', display: 'block',
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-0)' }}>
      {/* 顶栏 */}
      <header style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: isDark ? 'rgba(2,8,16,0.88)' : 'rgba(250,245,235,0.92)',
        backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--bdr)',
        display: 'flex', alignItems: 'center', padding: '0 24px', height: '52px', gap: '16px',
      }}>
        <button
          onClick={() => router.push('/')}
          style={{
            display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px',
            color: 'var(--tx-3)', background: 'none', border: 'none', cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: '16px' }}>‹</span>
          <span>返回</span>
        </button>
        <div style={{ width: '1px', height: '20px', background: 'var(--bdr-med)' }} />
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>合盘分析</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: '11px', color: 'var(--tx-3)' }}>感情 · 合伙 · 亲子 · 朋友</span>
      </header>

      {/* 主体 */}
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '32px 24px 80px' }}>

        {/* 标题 */}
        <div style={{ textAlign: 'center', marginBottom: '36px' }}>
          <div style={{ fontSize: '28px', color: 'var(--ac)', opacity: 0.15, marginBottom: '12px' }}>☯</div>
          <h1 style={{ fontSize: '22px', fontWeight: 600, letterSpacing: '0.15em', color: 'var(--tx-0)', marginBottom: '8px' }}>
            紫微合盘
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--tx-3)', lineHeight: 1.6 }}>
            输入两个人的出生信息，AI 基于倪海厦体系分析双方命盘的缘分匹配度、感情走向与相处建议
          </p>
        </div>

        {/* 双栏表单 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '24px' }}
          className="heming-grid">
          {/* 甲方 */}
          <div style={cardStyle}>
            <span style={labelStyle}>甲方 — A</span>
            <BirthForm
              key={`a-${restoreKey}`}
              hideSubmit
              initialData={restored?.a}
              onSubmit={() => {}}
              onFormSave={setFormA}
            />
          </div>

          {/* 乙方 */}
          <div style={cardStyle}>
            <span style={labelStyle}>乙方 — B</span>
            <BirthForm
              key={`b-${restoreKey}`}
              hideSubmit
              initialData={restored?.b}
              onSubmit={() => {}}
              onFormSave={setFormB}
            />
          </div>
        </div>

        {/* ═══ 大合盘分析框（视觉中心，始终显示）════════════════ */}
        <div ref={analysisRef} style={{
          ...cardStyle,
          minHeight: '320px',
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: (!analysis && !analyzing) ? 'center' : 'flex-start',
        }}>
          {/* 区块标题 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: (analysis || analyzing) ? '20px' : '24px' }}>
            <span style={{ color: 'var(--ac)', opacity: 0.6 }}>◉</span>
            <span style={{ fontSize: '11px', letterSpacing: '0.3em', color: 'var(--tx-3)' }}>合盘分析 · HEMING</span>
          </div>

          {/* 状态分支 */}
          {!analysis && !analyzing && (
            <div style={{ textAlign: 'center', padding: '32px 0' }}>
              <div style={{ fontSize: '13px', color: 'var(--tx-3)', marginBottom: '24px', lineHeight: 1.7 }}>
                填好双方出生信息后，点击下方按钮<br />
                AI 将基于倪海厦体系深度分析两人缘分匹配度
              </div>
              <button
                onClick={() => runAnalysis()}
                style={{
                  padding: '14px 40px', borderRadius: 'var(--r-pill)', border: 'none',
                  background: 'linear-gradient(135deg, #9a6210, #c88020)',
                  color: '#fff8e8', fontSize: '14px', fontWeight: 600,
                  letterSpacing: '0.15em', cursor: 'pointer',
                  boxShadow: '0 4px 16px rgba(140,100,20,0.25)',
                  transition: 'transform 0.15s',
                }}
                onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
                onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(0)'; }}
              >
                开始合盘分析
              </button>
              {formError && (
                <div style={{ marginTop: '20px', fontSize: '13px', color: '#dc2626' }}>
                  {formError}
                </div>
              )}
            </div>
          )}

          {analyzing && !analysis && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px 0', color: 'var(--tx-3)', fontSize: '13px' }}>
              <div style={{
                width: '14px', height: '14px',
                border: '2px solid var(--bdr-med)', borderTopColor: 'var(--ac)',
                borderRadius: '50%', animation: 'spin 0.8s linear infinite',
              }} />
              正在对比双方命盘…
            </div>
          )}

          {analysis && <AiContent text={analysis} streaming={analyzing} />}

          {interrupted && (
            <p style={{ marginTop: '8px', fontSize: '12px', color: 'var(--ji)' }}>解读中断，本次不计次数</p>
          )}

          {notice && (
            <div style={{ padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--bdr)', background: 'var(--bg-card)', fontSize: '13px', color: 'var(--tx-2)', marginTop: '12px', textAlign: 'center' }}>
              <p>{notice.text}</p>
              {notice.login && (
                <a
                  href={HEMING_LOGIN_URL}
                  style={{ display: 'inline-block', marginTop: '8px', padding: '6px 14px', borderRadius: 'var(--r-sm)', background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
                >
                  登录
                </a>
              )}
            </div>
          )}

          {analysisError && (
            <div style={{ padding: '12px 16px', borderRadius: '10px', border: '1px solid var(--bdr)', background: 'var(--bg-card)', fontSize: '13px', color: 'var(--tx-2)', marginTop: '12px' }}>
              {apiMissing
                ? '开源版不含合盘 AI 分析接口（/api/heming），需要你自己实现后才能用。两人的命盘可以分别到「排盘」页（/chart）查看。'
                : '分析暂时不可用，请重试。'}
            </div>
          )}
        </div>

        {/* ═══ 针对合盘的追问聊天框（仅分析完成后显示）═══════════ */}
        {analysis && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '16px' }}>
            <div style={{ fontSize: '11px', letterSpacing: '0.2em', color: 'var(--tx-3)', marginBottom: '4px' }}>
              针对此次合盘继续追问
            </div>

            {/* 快捷问题 */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                '感情匹配度如何？',
                '适合合伙创业吗？',
                '两人结婚是否合适？',
                '哪方面最容易产生矛盾？',
                '财运是否互补？',
              ].map(q => (
                <button
                  key={q}
                  onClick={() => { setQuestion(q); runAnalysis(q); }}
                  disabled={analyzing}
                  style={{
                    fontSize: '12px', padding: '6px 14px',
                    borderRadius: 'var(--r-pill)',
                    border: '1px solid var(--bdr-med)',
                    background: 'transparent', color: 'var(--tx-2)',
                    cursor: analyzing ? 'not-allowed' : 'pointer',
                    opacity: analyzing ? 0.5 : 1,
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={e => { if (!analyzing) (e.currentTarget as HTMLElement).style.borderColor = 'var(--ac-bdr)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--bdr-med)'; }}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* 输入框 + 追问按钮 */}
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !analyzing) runAnalysis(question || undefined); }}
                placeholder="继续追问，如：哪几年是两人感情关键期？"
                maxLength={MAX_QUESTION}
                disabled={analyzing}
                className="input-base"
                style={{ fontSize: '13px', flex: 1 }}
              />
              <button
                onClick={() => runAnalysis(question || undefined)}
                disabled={analyzing}
                style={{
                  padding: '10px 20px', borderRadius: 'var(--r-sm)', border: 'none',
                  background: analyzing ? 'var(--bg-2)' : 'var(--tx-0)',
                  color: analyzing ? 'var(--tx-3)' : 'var(--bg-0)',
                  fontSize: '13px', fontWeight: 500,
                  cursor: analyzing ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s', whiteSpace: 'nowrap',
                }}
              >
                {analyzing ? '分析中…' : '继续追问'}
              </button>
            </div>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 680px) {
          .heming-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
