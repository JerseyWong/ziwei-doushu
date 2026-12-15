import type { BirthInfo } from '@/lib/ziwei/types';

export type PendingBirth =
  | { kind: 'chart'; birthInfo: BirthInfo }
  | { kind: 'heming'; a: BirthInfo; b: BirthInfo; question?: string };

const KEY = 'ziwei:pendingBirth';

export function savePendingBirth(v: PendingBirth): void {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* 存储不可用时忽略 */ }
}

// 读出即删；解析失败返回 null 并删除
export function takePendingBirth(): PendingBirth | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    localStorage.removeItem(KEY);
    const v = JSON.parse(raw);
    if (v && (v.kind === 'chart' || v.kind === 'heming')) return v as PendingBirth;
    return null;
  } catch {
    try { localStorage.removeItem(KEY); } catch { /* 忽略 */ }
    return null;
  }
}
