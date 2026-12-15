import assert from 'node:assert/strict';
import { readSse } from '../../lib/client/sse';

function streamOf(s: string, size: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(s);
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i >= bytes.length) { c.close(); return; }
      c.enqueue(bytes.slice(i, i + size));
      i += size;
    },
  });
}

async function run(s: string, size: number) {
  let text = '';
  const r = await readSse(streamOf(s, size), t => { text += t; });
  return { r, text };
}

async function main() {
const ok = 'data: {"delta":{"text":"你好"}}\n\ndata: [DONE]\n\n';
for (const size of [1, 2, 3, 5, 1000]) {
  assert.deepEqual(await run(ok, size), { r: 'done', text: '你好' }, `size ${size}`);
}
assert.deepEqual(await run(ok.replace(/\n/g, '\r\n'), 3), { r: 'done', text: '你好' }, 'CRLF');
assert.deepEqual(
  await run('data: {"delta":{"text":"甲"}}\n\ndata: {"error":"interrupted"}\n\n', 3),
  { r: 'interrupted', text: '甲' },
);
assert.equal((await run('data: {"delta":{"text":"甲"}}\n\n', 4)).r, 'interrupted', '无 [DONE] 即中断');
assert.equal((await run('data: {"delta":{"text":"甲"}}\n\ndata: [DONE]', 4)).r, 'done', '末行无换行');
console.log('client-sse ok');
}
main().catch(e => { console.error(e); process.exit(1); });
