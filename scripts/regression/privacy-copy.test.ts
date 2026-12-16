import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const privacy = read('app/privacy/page.tsx');
const terms = read('app/terms/page.tsx');
const layout = read('app/layout.tsx');
const envExample = read('.env.example');

for (const [name, src] of [['隐私页', privacy], ['条款页', terms]] as const) {
  for (const word of ['手机', '会员', '支付宝', '微信支付']) {
    assert.ok(!src.includes(word), `${name}不应含「${word}」`);
  }
}
for (const word of ['邮箱', '浏览器', 'Ouranic', 'CC BY 4.0', '不保存', '仅供参考']) {
  assert.ok(privacy.includes(word), `隐私页应含「${word}」`);
}
assert.ok(terms.includes('仅供参考'), '条款页应含「仅供参考」');

assert.ok(!layout.includes('808FFC6023A2C359B375DD860FEDA856'), 'layout 不应含上游 Bing 验证码');
assert.match(layout, /process\.env\.NEXT_PUBLIC_BING_VERIFICATION/);

assert.ok(!/DEEPSEEK|MIMO|AI_PROVIDER/.test(envExample), '.env.example 不应再有 DeepSeek 一组');
for (const k of ['DATABASE_URL', 'DATASET_DATABASE_URL', 'AUTH_SECRET', 'AUTH_RESEND_KEY', 'EMAIL_FROM', 'GEMINI_API_KEY',
  'AI_MODEL=gemini-3.8-flash', 'AI_MAX_OUTPUT_TOKENS=4096', 'AI_THINKING_BUDGET=1024', 'DAILY_MESSAGE_LIMIT=20',
  'GLOBAL_DAILY_LIMIT=500', 'ADMIN_EMAILS', 'CRON_SECRET', 'NEXT_PUBLIC_SITE_URL=https://ziwei.jerseywang.tech']) {
  assert.ok(envExample.includes(k), `.env.example 应含 ${k}`);
}

console.log('privacy-copy: ok');
