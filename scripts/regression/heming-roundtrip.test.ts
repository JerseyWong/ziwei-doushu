import assert from 'node:assert/strict';
import { formToBirthInfo } from '../../lib/ziwei/share';
import { generateChart } from '../../lib/ziwei/algorithm';
import { birthToForm, withOrigInput } from '../../lib/client/hemingPending';
import { savePendingBirth, takePendingBirth } from '../../lib/client/pendingBirth';
import type { BirthFormState } from '../../components/BirthForm';

const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
} });

const base: BirthFormState = { name: '', year: '1990', month: '5', day: '9', clockHour: '8', clockMinute: '0',
  unknownTime: false, province: '', city: '', longitude: 120, gender: 'male' };
const samples: Record<string, BirthFormState> = {
  known: base,
  late23_30: { ...base, clockHour: '23', clockMinute: '30', name: '甲' },
  lon75CrossDay: { ...base, clockHour: '23', clockMinute: '10', province: '新疆', city: '喀什', longitude: 75, gender: 'female' },
  lon75EarlyMorning: { ...base, clockHour: '1', clockMinute: '10', province: '新疆', city: '喀什', longitude: 75 },
  unknown: { ...base, unknownTime: true },
};

for (const [name, form] of Object.entries(samples)) {
  const info = formToBirthInfo(form);
  store.clear();
  savePendingBirth({ kind: 'heming', a: withOrigInput(info, form), b: withOrigInput(info, form), question: 'q' });
  // 挂载恢复路径：takePendingBirth → birthToForm → formToBirthInfo
  const pending = takePendingBirth();
  assert.equal(pending?.kind, 'heming');
  if (pending?.kind !== 'heming') throw new Error('unreachable');
  const back = formToBirthInfo({ ...base, ...birthToForm(pending.a) } as BirthFormState);
  assert.deepEqual(back, info, `${name}: round trip must equal original birthInfo`);
  // 暂存的盘与原盘一致
  assert.deepEqual(generateChart(pending.a).birthInfo.hour, generateChart(info).birthInfo.hour);
  assert.deepEqual(generateChart(back).palaces, generateChart(info).palaces, `${name}: same chart`);
  // 请求体用的 birthInfo 不带 origInput
  assert.equal('origInput' in info, false);
}
// 确认样本确实覆盖换日
assert.equal(formToBirthInfo(samples.late23_30).day, 10);
assert.equal(formToBirthInfo(samples.lon75EarlyMorning).day, 8);
console.log('heming-roundtrip ok');
