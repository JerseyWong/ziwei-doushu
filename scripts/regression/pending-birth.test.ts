import assert from 'node:assert/strict';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => store.get(k) ?? null,
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  get length() { return store.size; },
} as Storage;

import { savePendingBirth, takePendingBirth } from '../../lib/client/pendingBirth';

const b = { year: 1990, month: 1, day: 1, hour: 8, gender: 'male' } as never;
assert.equal(takePendingBirth(), null);
savePendingBirth({ kind: 'chart', birthInfo: b });
assert.deepEqual(takePendingBirth(), { kind: 'chart', birthInfo: b });
assert.equal(takePendingBirth(), null, '读出即删');
savePendingBirth({ kind: 'heming', a: b, b, question: '问' });
assert.equal(takePendingBirth()?.kind, 'heming');
store.set('ziwei:pendingBirth', '{坏');
assert.equal(takePendingBirth(), null);
assert.equal(store.has('ziwei:pendingBirth'), false, '坏数据被删除');
console.log('pending-birth ok');
