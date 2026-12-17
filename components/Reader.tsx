'use client';
import { useId, useRef } from 'react';
import { AiContent, sectionTitles } from './AiContent';
import Modal from './Modal';

interface ReaderProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 小标题下的说明，如提问原文 */
  subtitle?: string;
  text: string;
}

/** 阅读面板：宽约 760px、满屏高（手机全屏），大字号，顶部按小标题生成目录可跳转。 */
export default function Reader({ open, onClose, title, subtitle, text }: ReaderProps) {
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const sections = sectionTitles(text);
  const jump = (i: number) => {
    bodyRef.current?.querySelector(`[data-section="${i}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <Modal open={open} onClose={onClose} labelledBy={titleId} width={760} className="zw-reader">
      <div className="flex flex-col h-full">
        <header className="shrink-0 px-5 pt-4 pb-3" style={{ borderBottom: '1px solid var(--bdr)' }}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 id={titleId} className="text-[17px] font-semibold" style={{ color: 'var(--tx-1)' }}>{title}</h1>
              {subtitle && <p className="mt-0.5 text-[13px] truncate" style={{ color: 'var(--tx-3)' }}>{subtitle}</p>}
            </div>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="shrink-0 px-3 py-1 rounded-lg text-[13px]"
              style={{ border: '1px solid var(--bdr)', color: 'var(--tx-2)' }}
            >
              关闭
            </button>
          </div>
          {sections.length > 1 && (
            <nav aria-label="目录" className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {sections.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => jump(i)}
                  className="shrink-0 px-2.5 py-1 rounded-full text-[12px] whitespace-nowrap hover:opacity-80"
                  style={{ border: '1px solid var(--ac-bdr)', background: 'var(--ac-bg)', color: 'var(--ac)' }}
                >
                  {s}
                </button>
              ))}
            </nav>
          )}
        </header>
        <div ref={bodyRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-8 py-5">
          <AiContent text={text} size="lg" />
        </div>
      </div>
    </Modal>
  );
}
