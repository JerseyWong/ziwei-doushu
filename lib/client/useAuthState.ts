'use client';
import { useCallback, useEffect, useState } from 'react';
import { savePendingBirth } from '@/lib/client/pendingBirth';
import type { BirthInfo } from '@/lib/ziwei/types';

export const QUOTA_REFRESH_EVENT = 'ziwei:quota-refresh';

/** 通知所有已挂载的 AuthBadge / useAuthState 重新读取 /api/quota。 */
export function refreshQuota(): void {
  window.dispatchEvent(new Event(QUOTA_REFRESH_EVENT));
}

export type AuthState = {
  status: 'loading' | 'anon' | 'user';
  remaining?: number;
  limit?: number;
  refresh(): void;
};

type QuotaBody = { loggedIn: false } | { loggedIn: true; remaining: number; limit: number };

/** 登录状态与今日剩余次数（读 /api/quota）。refresh() 会同时刷新页头的 AuthBadge。 */
export function useAuthState(): AuthState {
  const [state, setState] = useState<Omit<AuthState, 'refresh'>>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch('/api/quota', { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<QuotaBody>) : null))
        .then((q) => {
          if (!alive || !q) return;
          setState(q.loggedIn ? { status: 'user', remaining: q.remaining, limit: q.limit } : { status: 'anon' });
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(QUOTA_REFRESH_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(QUOTA_REFRESH_EVENT, load);
    };
  }, []);

  const refresh = useCallback(() => refreshQuota(), []);
  return { ...state, refresh };
}

export const CHART_LOGIN_URL = '/login?callbackUrl=/chart';

/** 跳去登录前暂存当前出生信息，登录回来后排盘页据此恢复同一张盘。 */
export function savePendingChart(birthInfo: BirthInfo): void {
  savePendingBirth({ kind: 'chart', birthInfo });
}
