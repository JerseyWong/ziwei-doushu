'use client';
import { useCallback, useEffect, useState } from 'react';
import type { LunarMonthPolicy } from '@/lib/ziwei/algorithm';
import type { BirthInfo } from '@/lib/ziwei/types';

/** 服务器存的出生信息（不含姓名、经度） */
export type SavedBirth = Pick<BirthInfo, 'year' | 'month' | 'day' | 'hour' | 'gender' | 'origInput' | 'province' | 'city'> & {
  leapMonthPolicy?: LunarMonthPolicy;
};
export interface SavedChart { id: string; label: string; isSelf: boolean; birth: SavedBirth }

export const LABEL_MAX = 10;

const ERROR_TEXT: Record<string, string> = {
  consent_required: '请先勾选同意保存',
  limit_reached: '常用盘已满 9 张，请先删除一张',
  invalid_label: `称呼需为 1–${LABEL_MAX} 个字`,
  not_found: '这张盘已不存在，请刷新',
  unauthorized: '登录已失效，请重新登录',
  bad_request: '出生信息不完整，无法保存',
};

export class SaveError extends Error {}

async function call(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  if (!res.ok) {
    const code = await res.json().then(b => b?.error, () => undefined);
    throw new SaveError(ERROR_TEXT[code as string] ?? '操作失败，请稍后重试');
  }
  return res;
}

/** 只取排盘与展示要用的字段 */
export function toSavedBirth(b: BirthInfo & { leapMonthPolicy?: LunarMonthPolicy }): SavedBirth {
  const { year, month, day, hour, gender, origInput, province, city, leapMonthPolicy } = b;
  return {
    year, month, day, hour, gender,
    ...(origInput ? { origInput } : {}),
    ...(province ? { province } : {}),
    ...(city ? { city } : {}),
    ...(leapMonthPolicy ? { leapMonthPolicy } : {}),
  };
}

/** 判断两份出生信息是不是同一张盘 */
export function sameBirth(a: SavedBirth, b: SavedBirth): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.gender === b.gender
    // 存的时候没有闰月口径（按默认起盘）就不比口径
    && (!a.leapMonthPolicy || !b.leapMonthPolicy || a.leapMonthPolicy === b.leapMonthPolicy);
}

/** 当前登录用户保存的命盘；enabled 为 false（未登录）时不请求 */
export function useSavedCharts(enabled: boolean) {
  const [charts, setCharts] = useState<SavedChart[]>([]);
  const [consented, setConsented] = useState(false);
  const [maxOther, setMaxOther] = useState(9);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const body = await (await call('/api/charts')).json();
      setCharts(body.charts ?? []);
      setConsented(!!body.consented);
      setMaxOther(body.maxOther ?? 9);
    } catch { /* 读不到就当没有 */ }
    setLoaded(true);
  }, [enabled]);

  useEffect(() => { void reload(); }, [reload]);

  const create = async (input: { label: string; birth: SavedBirth; isSelf: boolean; consent: boolean }) => {
    await call('/api/charts', { method: 'POST', body: JSON.stringify(input) });
    await reload();
  };
  const update = async (id: string, patch: { label?: string; isSelf?: boolean }) => {
    await call(`/api/charts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
    await reload();
  };
  const remove = async (id: string) => {
    await call(`/api/charts/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await reload();
  };

  const others = charts.filter(c => !c.isSelf).length;
  return { charts, consented, maxOther, others, loaded, reload, create, update, remove };
}
