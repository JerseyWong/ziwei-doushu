import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const privacy = read('app/privacy/page.tsx');
const terms = read('app/terms/page.tsx');
const layout = read('app/layout.tsx');
const envExample = read('.env.example');
const panel = read('components/AnalysisPanel.tsx');
const readme = read('README.md');

for (const [name, src] of [['隐私页', privacy], ['条款页', terms]] as const) {
  for (const word of ['手机', '会员', '支付宝', '微信支付']) {
    assert.ok(!src.includes(word), `${name}不应含「${word}」`);
  }
}
for (const word of ['邮箱', '浏览器', 'Ouranic', 'CC BY 4.0', '不保存', '仅供参考']) {
  assert.ok(privacy.includes(word), `隐私页应含「${word}」`);
}
assert.ok(terms.includes('仅供参考'), '条款页应含「仅供参考」');

// 数据集署名（DATASET-LICENSE 与设计第 3 节）：名称版本、来源、GitHub 仓库、作者、CC BY 4.0 许可链接
const REPO = 'https://github.com/Renhuai123/ziwei-doushu';
const CC = 'https://creativecommons.org/licenses/by/4.0/';
for (const [name, src] of [['隐私页', privacy], ['条款页', terms], ['命盘分析面板', panel]] as const) {
  for (const k of ['紫微斗数开源解读数据集 v5.0', 'https://ouranic.cn', REPO, '王多鱼AI', CC]) {
    assert.ok(src.includes(k), `${name}署名应含「${k}」`);
  }
}
for (const [name, src] of [['隐私页', privacy], ['条款页', terms]] as const) {
  for (const k of ['https://ouranic.ai', '885,360', '按原文展示，未改写']) assert.ok(src.includes(k), `${name}应含「${k}」`);
}

// 隐私页与实际存储一致
for (const k of ['30 天', '1 小时', '约 1 天', '哈希', '刷新或离开页面即清空', '默认每人每天 20 次', 'Vercel Analytics', '不记录模型服务或邮件服务返回的错误原文']) {
  assert.ok(privacy.includes(k), `隐私页应含「${k}」`);
}
for (const word of ['只保存三类', '定期清理', '清除浏览器数据后就看不到', '每天最多 500 次']) {
  assert.ok(!privacy.includes(word), `隐私页不应含「${word}」`);
}
for (const k of ['保存的命盘（可选）', '勾选同意', '1 张本命盘与 9 张常用盘', '公历出生日期', '出生省市', '移出白名单', '在排盘页自行删除', '未保存的命盘仍是用完即丢', '2026-12-18']) {
  assert.ok(privacy.includes(k), `隐私页应含「${k}」`);
}
assert.ok(!privacy.includes('用完即丢，<strong>服务器不保存</strong>。为方便'), '隐私页第 2 节不应再绝对地说出生信息一律不保存');
assert.ok(!/本地存储保存[^。]*对话记录/.test(privacy), '隐私页不应说对话记录存在本地存储');
assert.ok(!terms.includes('每天最多 500 次'), '条款页不应写死全站 500 次');

assert.ok(!layout.includes('808FFC6023A2C359B375DD860FEDA856'), 'layout 不应含上游 Bing 验证码');
assert.match(layout, /process\.env\.NEXT_PUBLIC_BING_VERIFICATION/);

assert.ok(!/DEEPSEEK|MIMO|AI_PROVIDER/.test(envExample), '.env.example 不应再有 DeepSeek 一组');
for (const k of ['DATABASE_URL', 'DATASET_DATABASE_URL', 'AUTH_SECRET', 'AUTH_RESEND_KEY', 'EMAIL_FROM', 'GEMINI_API_KEY',
  'AI_MODEL=gemini-3.8-flash', 'AI_MAX_OUTPUT_TOKENS=8192', 'AI_THINKING_LEVEL=high', 'DAILY_MESSAGE_LIMIT=20',
  'GLOBAL_DAILY_LIMIT=500', 'ADMIN_EMAILS', 'CRON_SECRET', 'NEXT_PUBLIC_SITE_URL=https://ziwei.jerseywang.tech',
  '\nSITE_URL=https://ziwei.jerseywang.tech']) {
  assert.ok(envExample.includes(k), `.env.example 应含 ${k}`);
}

assert.ok(/`SITE_URL`[^\n]*https:\/\/ziwei\.jerseywang\.tech/.test(readme), 'README 部署一节应写明 SITE_URL 线上取值');

console.log('privacy-copy: ok');

// 联系邮箱取自 ADMIN_EMAILS，不写死、不留占位
for (const [name, src] of [['隐私页', privacy], ['条款页', terms]] as const) {
  assert.ok(src.includes('contactEmail()') && src.includes('mailto:'), `${name}应显示站长联系邮箱`);
  assert.ok(!src.includes('站长公布的邮箱'), `${name}不应留「站长公布的邮箱」占位`);
}

// 排盘页与合盘页：本站是小范围内部试用，不留上游「引擎 Demo / 商业版 / 开源版不含接口」的说法
{
  const chartPage = read('app/chart/page.tsx');
  const hemingPage = read('app/heming/page.tsx');
  assert.ok(chartPage.includes('小范围内部试用'), '排盘页应说明小范围内部试用');
  for (const word of ['引擎 Demo', '商业版界面']) assert.ok(!chartPage.includes(word), `排盘页不应含「${word}」`);
  assert.ok(!hemingPage.includes("'开源版不含"), '合盘页提示不应说开源版不含接口');
}
