'use client';
import { useEffect, useRef, useState } from 'react';
import { AiContent } from './AiContent';
import Reader from './Reader';
import { detectTimeTarget } from '@/lib/ziwei/timeRefs';
import { readSse } from '@/lib/client/sse';
import { CHART_LOGIN_URL, refreshQuota, savePendingChart } from '@/lib/client/useAuthState';
import type { TopicKey } from '@/lib/ziwei/db-analysis';
import type { BirthInfo } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';
import { hourName, lunarDayName, lunarMonthName, type FlowMoment } from '@/lib/ziwei/flow';

const MAX_HISTORY = 10;
const MAX_CHARS = 4000;

interface Message {
  role: 'user' | 'assistant';
  content: string;
  /** 流中途失败：保留已输出部分并提示不计次数 */
  interrupted?: boolean;
  /** 这条提问让命盘自动切换了运限：说明与切回用的原时间 */
  jump?: { label: string; prev: { view: YunxianView; moment: FlowMoment } };
}

type Notice = { text: string; login?: boolean };

export interface PendingQuestion { id: number; text: string }

interface AiChatProps {
  birthInfo: BirthInfo;
  view: YunxianView;
  /** 命盘上选定的农历时刻，随请求发给服务器 */
  moment: FlowMoment;
  /** 提问里识别到别的时间时，让命盘切过去（或点「切回」） */
  onTimeJump?: (view: YunxianView, moment: FlowMoment) => void;
  topic: TopicKey;
  /** 外部（「让 AI 展开讲讲」）发来的问题；id 变化即发送一次 */
  pendingQuestion?: PendingQuestion | null;
  /** 今日剩余次数（显示在标题栏） */
  remaining?: number;
  /** 对话是否已开始（有消息、正在回答或有提示）；面板据此分配上下高度 */
  onActiveChange?: (active: boolean) => void;
}

/** 还没提问时给出的示例问题；点击即发送，计 1 次 */
export function sampleQuestions(view: YunxianView, moment: FlowMoment): string[] {
  const y = moment.year;
  const month = `${y} 年${lunarMonthName(moment.month, moment.leap)}`;
  switch (view) {
    case 'liuyue': return [`${month}运势怎么样？`, '这个月感情和人际要注意什么？', '这个月适合推进工作上的事吗？'];
    case 'liuri': return [`${month}${lunarDayName(moment.day)}这天运势如何？`, '这天适合签约、出行吗？', '这天要避开什么？'];
    case 'liushi': return [`${lunarMonthName(moment.month, moment.leap)}${lunarDayName(moment.day)}${hourName(moment.hour)}适合办什么事？`, '这个时辰要避开什么？'];
    case 'xiaoxian': return [`${y} 年小限有什么影响？`, `${y} 年逐月运势怎么样？`, `${y} 年事业和财运如何？`];
    case 'liunian': return [`${y} 年逐月运势怎么样？`, `${y} 年事业和财运如何？`, `${y} 年感情要注意什么？`];
    case 'daxian': return ['这步大限整体走势怎么样？', '这十年事业上要注意什么？', '这十年感情和家庭要注意什么？'];
    default: return ['我的性格优缺点是什么？', '我适合什么样的工作？', '感情上要注意什么？'];
  }
}

function noticeFor(status: number, reason: unknown): Notice {
  if (status === 401) return { text: '登录后才能向 AI 提问', login: true };
  if (status === 429 && reason === 'user_limit') return { text: '今日次数已用完，北京时间 0 点恢复' };
  if (status === 429 && reason === 'global_limit') return { text: '今天的试用名额已满，请明天再来' };
  if (status === 409) return { text: '上一条还在回答中' };
  if (status === 400) return { text: `提问内容不符合要求（单条不超过 ${MAX_CHARS} 字）` };
  return { text: '请求失败，请稍后重试' };
}

/** 每秒刷新的已等待秒数 */
function useElapsed(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
}

/** 等待与输出时的进度提示：阶段 + 已等待秒数 */
function WaitingHint({ seconds, streaming }: { seconds: number; streaming: boolean }) {
  if (streaming) {
    return (
      <p data-testid="ai-progress" className="mt-2 text-[11px] animate-pulse" style={{ color: 'var(--tx-3)' }}>
        正在输出… 已用 {seconds} 秒
      </p>
    );
  }
  const stage = seconds < 4 ? '正在整理盘面与运限材料' : 'AI 正在推演';
  return (
    <div data-testid="ai-progress" className="rounded-lg px-3 py-2 text-[12px]" style={{ background: 'var(--bg-card)', border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}>
      <p className="flex items-center gap-2">
        <span className="inline-block w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--ac)' }} />
        {stage}… <span style={{ color: 'var(--tx-3)' }}>已等待 {seconds} 秒</span>
      </p>
      {seconds >= 4 && (
        <p className="mt-1 text-[11px]" style={{ color: 'var(--tx-3)' }}>
          先推演再作答，开始出字前需要一些时间；逐月、逐年这类问题通常要 20–40 秒。
        </p>
      )}
    </div>
  );
}

/** AI 对话：每条提问计 1 次；对话只存在组件状态里，不写服务器。 */
export default function AiChat({ birthInfo, view, moment, onTimeJump, topic, pendingQuestion, remaining, onActiveChange }: AiChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const seconds = useElapsed(startedAt);
  const [notice, setNotice] = useState<Notice | null>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const loadingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const active = messages.length > 0 || loading || notice !== null;
  useEffect(() => { onActiveChange?.(active); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  // 离开页面时中止进行中的请求，服务器据此退还次数并解锁
  useEffect(() => () => abortRef.current?.abort(), []);

  const [reading, setReading] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const lastUserRef = useRef<HTMLDivElement>(null);

  // 新提问：把这条提问滚到顶，之后回答从它下面展开，不跟着输出往下跳
  const userCount = messages.filter(m => m.role === 'user').length;
  useEffect(() => {
    const box = scrollRef.current, el = lastUserRef.current;
    if (box && el) box.scrollTop = Math.max(0, el.offsetTop - 8); // 滚动区为 relative，offsetTop 即相对它
  }, [userCount]);
  useEffect(() => {
    if (notice && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [notice]);

  const updateLast = (patch: Partial<Message>) =>
    setMessages(prev => {
      const next = [...prev];
      next[next.length - 1] = { ...next[next.length - 1], ...patch };
      return next;
    });

  const send = async (raw: string, fromInput: boolean) => {
    const text = raw.trim();
    if (!text) return;
    if (loadingRef.current) { setNotice({ text: '上一条还在回答中' }); return; }
    loadingRef.current = true;
    setLoading(true);
    setStartedAt(Date.now());
    setNotice(null);
    if (fromInput) setInput('');

    // 提问里提到别的时间：命盘先切过去，本次请求就按切过去的时间带材料
    const target = detectTimeTarget(text, { view, moment });
    const time = target ? { view: target.view, moment: target.moment } : { view, moment };
    if (target) onTimeJump?.(target.view, target.moment);

    const history = [...messagesRef.current, { role: 'user' as const, content: text }]
      .filter(m => m.content.trim() !== '')
      .slice(-MAX_HISTORY)
      .map(m => ({ role: m.role, content: m.content }));
    setMessages(prev => [...prev, {
      role: 'user', content: text,
      ...(target ? { jump: { label: target.label, prev: { view, moment } } } : {}),
    }]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let res: Response | null = null;
    try {
      res = await fetch('/api/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          birthInfo, messages: history, view: time.view, liunianYear: time.moment.year, topic,
          month: time.moment.month, leapMonth: time.moment.leap, day: time.moment.day, hour: time.moment.hour,
        }),
        signal: ctrl.signal,
      });
    } catch {
      res = null;
    }

    if (ctrl.signal.aborted) return;

    if (!res || !res.ok || !res.body) {
      // 被拒绝（未登录、次数用完、并发等）：撤回这条提问，不留在记录里
      const reason = res ? await res.json().then(b => b?.reason, () => undefined) : undefined;
      setMessages(prev => prev.slice(0, -1));
      if (fromInput) setInput(text);
      setNotice(res ? noticeFor(res.status, reason) : { text: '网络异常，请稍后重试' });
      loadingRef.current = false;
      setLoading(false);
      setStartedAt(null);
      return;
    }

    setMessages(prev => [...prev, { role: 'assistant', content: '' }]);
    let answer = '';
    const outcome = await readSse(res.body, t => {
      answer += t;
      updateLast({ content: answer });
    });
    if (ctrl.signal.aborted) return;
    if (outcome === 'interrupted') updateLast({ content: answer, interrupted: true });
    abortRef.current = null;
    loadingRef.current = false;
    setLoading(false);
    setStartedAt(null);
    refreshQuota();
  };

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (pendingQuestion) void sendRef.current(pendingQuestion.text, false);
  }, [pendingQuestion?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastUserIdx = messages.map(m => m.role).lastIndexOf('user');
  const readingMsg = reading !== null ? messages[reading] : null;
  const questionOf = (i: number) => (messages[i - 1]?.role === 'user' ? messages[i - 1].content : '');

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="shrink-0 px-4 pt-3 flex items-center gap-1.5 text-[11px] tracking-widest" style={{ color: 'var(--tx-3)' }}>
        <span style={{ color: 'var(--ac)' }}>✦</span>问 AI
        {typeof remaining === 'number' && (
          <span className="ml-auto tracking-normal text-[11px]">今日剩余 {remaining} 次 · 每条提问计 1 次</span>
        )}
      </div>
      <div ref={scrollRef} className="relative flex-1 max-h-[70dvh] lg:max-h-none overflow-y-auto overscroll-contain px-4 py-3 space-y-4 min-h-0">
        {!active && (
          <div className="flex flex-wrap gap-1.5">
            {sampleQuestions(view, moment).map(q => (
              <button
                key={q}
                type="button"
                onClick={() => void send(q, false)}
                className="px-3 py-1.5 rounded-full text-[13px] transition-opacity hover:opacity-80"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) => {
          if (msg.role === 'user') {
            return (
              <div key={i} ref={i === lastUserIdx ? lastUserRef : undefined}>
                <div className="flex justify-end">
                  <div
                    className="max-w-[85%] rounded-xl px-3 py-2 text-[14px] whitespace-pre-wrap"
                    style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
                  >
                    {msg.content}
                  </div>
                </div>
                {msg.jump && (
                  <p className="mt-1 text-right text-[11px]" style={{ color: 'var(--tx-3)' }}>
                    命盘已切到 {msg.jump.label}
                    <button
                      type="button"
                      onClick={() => onTimeJump?.(msg.jump!.prev.view, msg.jump!.prev.moment)}
                      className="ml-1.5 underline"
                      style={{ color: 'var(--ac)' }}
                    >
                      切回
                    </button>
                  </p>
                )}
              </div>
            );
          }
          const isLast = i === messages.length - 1;
          const collapsed = i < lastUserIdx && !expanded.has(i);
          const toggle = () => setExpanded(prev => {
            const next = new Set(prev);
            if (next.has(i)) next.delete(i); else next.add(i);
            return next;
          });
          return (
            <div key={i}>
              <div className="text-[11px] tracking-widest mb-2 flex items-center gap-1.5" style={{ color: 'var(--tx-3)' }}>
                <span style={{ color: 'var(--ac)', opacity: 0.4 }}>✦</span>
                AI 解读
                <span className="ml-auto flex gap-1.5 tracking-normal">
                  {i < lastUserIdx && (
                    <button type="button" onClick={toggle} aria-expanded={!collapsed} className="px-2 py-0.5 rounded-md" style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}>
                      {collapsed ? '展开' : '收起'}
                    </button>
                  )}
                  {msg.content && !(loading && isLast) && (
                    <button type="button" onClick={() => setReading(i)} aria-haspopup="dialog" className="px-2 py-0.5 rounded-md" style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}>
                      ⤢ 展开阅读
                    </button>
                  )}
                </span>
              </div>
              {collapsed ? (
                <button type="button" onClick={toggle} className="text-[13px] text-left line-clamp-2" style={{ color: 'var(--tx-3)' }}>
                  {msg.content.replace(/\*\*|【|】/g, '').slice(0, 80)}…
                </button>
              ) : (
                <>
                  {msg.content && <AiContent text={msg.content} streaming={loading && isLast} />}
                  {loading && isLast && <WaitingHint seconds={seconds} streaming={!!msg.content} />}
                </>
              )}
              {msg.interrupted && (
                <p className="mt-1 text-[12px]" style={{ color: 'var(--ji)' }}>解读中断，本次不计次数</p>
              )}
            </div>
          );
        })}

        {loading && messages[messages.length - 1]?.role === 'user' && (
          <WaitingHint seconds={seconds} streaming={false} />
        )}

        {notice && (
          <div className="text-[12px] text-center" style={{ color: 'var(--tx-2)' }}>
            <p>{notice.text}</p>
            {notice.login && (
              <a
                href={CHART_LOGIN_URL}
                onClick={() => savePendingChart(birthInfo)}
                className="inline-block mt-2 px-3 py-1.5 rounded-lg"
                style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
              >
                登录
              </a>
            )}
          </div>
        )}
      </div>

      <div className="flex-shrink-0 px-3 pb-3 pt-2.5" style={{ borderTop: '1px solid var(--bdr)' }}>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            maxLength={MAX_CHARS}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) void send(input, true);
            }}
            placeholder="继续追问，如：今年适合换工作吗？"
            disabled={loading}
            className="flex-1 min-w-0 rounded-lg px-3 py-2.5 text-[14px] focus:outline-none transition-colors"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--bdr)', color: 'var(--tx-1)' }}
          />
          <button
            type="button"
            onClick={() => void send(input, true)}
            disabled={loading || !input.trim()}
            aria-label="发送"
            className="px-4 py-2.5 rounded-lg text-[13px] font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
          >
            {loading ? '…' : '发送'}
          </button>
        </div>
      </div>
      {readingMsg && (
        <Reader
          open
          onClose={() => setReading(null)}
          title="AI 解读"
          subtitle={questionOf(reading!)}
          text={readingMsg.content}
        />
      )}
    </div>
  );
}
