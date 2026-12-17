'use client';
import { useEffect, useRef, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** 无障碍名称（无可见标题时用） */
  label?: string;
  /** 指向可见标题的 id */
  labelledBy?: string;
  /** 最大宽度（像素），默认 520 */
  width?: number;
  className?: string;
  children: ReactNode;
}

/**
 * 原生 <dialog> 模态框：showModal 打开，Esc、返回手势、点遮罩都可关闭（closedby="any"，
 * Safari 不支持 closedby 时用指针位置判断点在框外再关）。
 */
export default function Modal({ open, onClose, label, labelledBy, width = 520, className = '', children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const handleClose = () => onCloseRef.current();
    d.addEventListener('close', handleClose);
    let cleanup = () => d.removeEventListener('close', handleClose);
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const down = (e: PointerEvent) => { pressedOutside = outside(e); };
      const up = (e: PointerEvent) => { if (pressedOutside && outside(e)) d.close(); };
      d.addEventListener('pointerdown', down);
      d.addEventListener('pointerup', up);
      const prev = cleanup;
      cleanup = () => { prev(); d.removeEventListener('pointerdown', down); d.removeEventListener('pointerup', up); };
    }
    return cleanup;
  }, []);

  return (
    <dialog
      ref={ref}
      className={`zw-modal ${className}`}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      style={{ ['--zw-modal-w' as string]: `${width}px` }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {open && children}
    </dialog>
  );
}
