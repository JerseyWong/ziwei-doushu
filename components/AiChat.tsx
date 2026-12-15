'use client';
import { useEffect, useRef, useState } from 'react';
import { AiContent } from './AiContent';
import { readSse } from '@/lib/client/sse';
import { CHART_LOGIN_URL, refreshQuota, savePendingChart } from '@/lib/client/useAuthState';
import type { TopicKey } from '@/lib/ziwei/db-analysis';
import type { BirthInfo } from '@/lib/ziwei/types';
import type { YunxianView } from '@/lib/ziwei/yunxian-context';

const MAX_HISTORY = 10;
const MAX_CHARS = 4000;

interface Message {
  role: 'user' | 'assistant';
  content: string;
  /** 流中途失败：保留已输出部分并提示不计次数 */
  interrupted?: boolean;
}

type Notice = { text: string; login?: boolean };

export interface PendingQuestion { id: number; text: string }

interface AiChatProps {
  birthInfo: BirthInfo;
  view: YunxianView;
  liunianYear: number;
  topic: TopicKey;
  /** 外部（「让 AI 展开讲讲」）发来的问题；id 变化即发送一次 */
  pendingQuestion?: PendingQuestion | null;
}

function noticeFor(status: number, reason: unknown): Notice {
  if (status === 401) return { text: '登录后才能向 AI 提问', login: true };
  if (status === 429 && reason === 'user_limit') return { text: '今日次数已用完，北京时间 0 点恢复' };
  if (status === 429 && reason === 'global_limit') return { text: '今天的试用名额已满，请明天再来' };
  if (status === 409) return { text: '上一条还在回答中' };
  if (status === 400) return { text: `提问内容不符合要求（单条不超过 ${MAX_CHARS} 字）` };
  return { text: '请求失败，请稍后重试' };
}

/** AI 对话：每条提问计 1 次；对话只存在组件状态里，不写服务器。 */
export default function AiChat({ birthInfo, view, liunianYear, topic, pendingQuestion }: AiChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const loadingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 离开页面时中止进行中的请求，服务器据此退还次数并解锁
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, notice]);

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
    setNotice(null);
    if (fromInput) setInput('');

    const history = [...messagesRef.current, { role: 'user' as const, content: text }]
      .filter(m => m.content.trim() !== '')
      .slice(-MAX_HISTORY)
      .map(m => ({ role: m.role, content: m.content }));
    setMessages(prev => [...prev, { role: 'user', content: text }]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let res: Response | null = null;
    try {
      res = await fetch('/api/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthInfo, messages: history, view, liunianYear, topic }),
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
    refreshQuota();
  };

  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => {
    if (pendingQuestion) void sendRef.current(pendingQuestion.text, false);
  }, [pendingQuestion?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4 min-h-0">
        {messages.length === 0 && !notice && (
          <p className="text-[10px] text-center pt-2" style={{ color: 'var(--tx-3)' }}>
            向 AI 追问命盘细节，每条提问计 1 次
          </p>
        )}

        {messages.map((msg, i) => {
          if (msg.role === 'user') {
            return (
              <div key={i} className="flex justify-end">
                <div
                  className="max-w-[85%] rounded-xl px-3 py-2 text-[11px] whitespace-pre-wrap"
                  style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
                >
                  {msg.content}
                </div>
              </div>
            );
          }
          const isLast = i === messages.length - 1;
          return (
            <div key={i}>
              <div className="text-[9px] tracking-widest mb-2 flex items-center gap-1.5" style={{ color: 'var(--tx-3)' }}>
                <span style={{ color: 'var(--ac)', opacity: 0.4 }}>✦</span>
                AI 解读
              </div>
              {msg.content && <AiContent text={msg.content} streaming={loading && isLast} />}
              {!msg.content && loading && isLast && (
                <p className="text-[10px] animate-pulse" style={{ color: 'var(--tx-3)' }}>解读生成中…</p>
              )}
              {msg.interrupted && (
                <p className="mt-1 text-[10px]" style={{ color: 'var(--ji)' }}>解读中断，本次不计次数</p>
              )}
            </div>
          );
        })}

        {notice && (
          <div className="text-[11px] text-center" style={{ color: 'var(--tx-2)' }}>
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

      <div className="flex-shrink-0 px-3 pb-3 pt-2" style={{ borderTop: '1px solid var(--bdr)' }}>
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
            className="flex-1 min-w-0 rounded-lg px-3 py-2 text-[11px] focus:outline-none transition-colors"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--bdr)', color: 'var(--tx-1)' }}
          />
          <button
            type="button"
            onClick={() => void send(input, true)}
            disabled={loading || !input.trim()}
            aria-label="发送"
            className="px-3 py-2 rounded-lg text-[11px] font-medium transition-all disabled:opacity-30 disabled:cursor-not-allowed"
            style={{ background: 'var(--ac-bg)', border: '1px solid var(--ac-bdr)', color: 'var(--ac)' }}
          >
            {loading ? '…' : '发送'}
          </button>
        </div>
      </div>
    </div>
  );
}
