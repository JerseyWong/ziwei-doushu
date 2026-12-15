import type { BirthFormState } from '@/components/BirthForm';
import type { BirthInfo } from '@/lib/ziwei/types';

/**
 * 登录前暂存用：给 birthInfo 补上 origInput（表单里实际填的年月日与钟点）。
 * formToBirthInfo 不写 origInput，没有它就无法还原真太阳时与晚子时换日前的日期。
 * 只用于暂存，不放进请求体。
 */
export function withOrigInput(info: BirthInfo, form: BirthFormState): BirthInfo {
  if (form.unknownTime) return info;
  return {
    ...info,
    origInput: {
      year: parseInt(form.year) || 0,
      month: parseInt(form.month) || 0,
      day: parseInt(form.day) || 0,
      clockHour: parseInt(form.clockHour) || 0,
      clockMinute: parseInt(form.clockMinute) || 0,
    },
  };
}

/** 暂存的出生信息 → 表单初值（有 origInput 用用户原始输入，没有则视为时辰不详） */
export function birthToForm(b: BirthInfo): Partial<BirthFormState> {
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
