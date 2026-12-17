import { connection } from 'next/server';
import { contactEmail } from '@/lib/server/contact';

export const metadata = { title: '隐私政策 · 紫微命盘', description: '紫微命盘隐私政策' };

export default async function PrivacyPage() {
  await connection();
  const email = contactEmail();
  return (
    <>
      <header style={{ position: 'sticky', top: 0, zIndex: 50, background: 'var(--bg-0)', borderBottom: '1px solid var(--bdr)', padding: '14px 24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <a href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--tx-3)', textDecoration: 'none' }}>
          <span style={{ fontSize: '16px' }}>‹</span>
          <span>返回首页</span>
        </a>
        <div style={{ width: '1px', height: '20px', background: 'var(--bdr-med)' }} />
        <span style={{ fontSize: '12px', color: 'var(--ac)', letterSpacing: '0.2em' }}>紫微命盘</span>
      </header>
      <main style={{ maxWidth: 800, margin: '0 auto', padding: '60px 24px 80px', color: 'var(--tx-1)', lineHeight: 1.8 }}>
        <h1 style={{ fontSize: 28, fontWeight: 600, marginBottom: 8 }}>隐私政策</h1>
        <p style={{ fontSize: 12, color: 'var(--tx-3)', marginBottom: 32 }}>最后更新：2026-12-18</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>1. 我们保存什么</h2>
      <p>本站用<strong>邮箱</strong>登录（邮箱里的一次性登录链接，没有密码，也无需提供其他账号信息）。服务器上保存以下信息：</p>
      <ul style={{ paddingLeft: 24 }}>
        <li><strong>账号记录</strong>：邮箱、账号是否停用、站长为你单独设置的每日上限（如有），用于登录和白名单核对；站长维护的白名单只含邮箱</li>
        <li><strong>登录会话</strong>：登录后保存一条会话记录，有效期 30 天，退出登录或被站长停用时删除</li>
        <li><strong>一次性登录令牌</strong>：只保存其哈希值，1 小时后失效</li>
        <li><strong>登录记录</strong>：登录请求的邮箱、IP 地址与时间，用于防刷；超过约 1 天的记录每天删除</li>
        <li><strong>用量次数</strong>：你每天（按北京时间日期）用了几次 AI 对话，以及全站每天的总次数</li>
        <li><strong>保存的命盘（可选）</strong>：仅在你主动保存并勾选同意后，才保存你起的称呼与排盘所需的出生信息（公历出生日期、时辰、性别、闰月口径、出生省市），每人最多 1 张本命盘与 9 张常用盘；可随时在排盘页删除；账号被停用或移出白名单时一并删除；不用于其他用途，不提供给第三方</li>
        <li><strong>进行中标记</strong>：AI 正在回答时的一条临时标记，用于防止同时发起多条，回答结束即删除</li>
      </ul>
      <p>此外，每次 AI 调用是否成功、错误类别、耗时和用掉的 token 数会被记录用于运维；<strong>不记录你的提问内容、AI 回答内容和出生信息</strong>，也不记录模型服务或邮件服务返回的错误原文。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>2. 出生信息</h2>
      <p>未保存的命盘仍是用完即丢：出生信息只在你发起命盘分析或 AI 对话的那一次请求里使用，<strong>服务器不保存</strong>。为方便使用，点登录前会把当前命盘的出生信息暂存在你自己的浏览器里，登录回来恢复命盘后即删除，不会上传到服务器长期保留。你主动保存的命盘按第 1 条处理。AI 调用与运维日志仍<strong>不记录出生信息</strong>。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>3. 对话记录</h2>
      <p>你与 AI 的对话只在当前页面里显示，<strong>刷新或离开页面即清空</strong>；服务器不保存对话记录，浏览器里也不留存。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>4. 命盘分析的数据来源</h2>
      <p>命盘分析的文字来自 <a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>紫微斗数开源解读数据集 v5.0</a>（885,360 张命盘 × 13 维，1950–2050）。来源：Ouranic（<a href="https://ouranic.cn" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>ouranic.cn</a> / <a href="https://ouranic.ai" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>ouranic.ai</a>）· <a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>https://github.com/Renhuai123/ziwei-doushu</a>；作者：王多鱼AI；许可：<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>CC BY 4.0</a>。命盘分析面板按原文展示，未改写；AI 对话会参考这些文字作答。</p>
      <p>其中引用的倪海厦老师《天纪》原话按 CC BY-NC-SA 4.0 许可使用。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>5. AI 解读</h2>
      <p>AI 对话由 Google Gemini 模型生成。为生成回答，你的提问、对话上下文以及由出生信息起出的盘面材料会在该次请求中发送给模型服务方，用于生成当次回答。AI 的解读可能出错，<strong>仅供参考</strong>，不构成医疗、投资、法律、心理咨询或重大人生决策建议。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>6. 第三方服务</h2>
      <p>除以下情形外，我们不会向第三方共享你的个人信息：</p>
      <ul style={{ paddingLeft: 24 }}>
        <li>邮件服务商（Resend）：发送登录链接</li>
        <li>云服务与数据库服务商（Vercel、Neon）：技术承载，存放第 1 条所列信息</li>
        <li>Vercel Analytics 与 Speed Insights：统计页面访问量与加载速度</li>
        <li>Google Gemini：生成 AI 回答（见第 5 条）</li>
        <li>司法机关或政府部门基于法律法规的合法要求</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>7. 用量限制</h2>
      <p>为控制成本，AI 对话<strong>默认每人每天 20 次</strong>，全站每天另有总上限，均按北京时间 0 点重置；站长可为个别用户调整上限，具体以页面显示的剩余次数为准。命盘分析本身不占用次数。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>8. 你的权利</h2>
      <ul style={{ paddingLeft: 24 }}>
        <li><strong>删除</strong>：可发邮件联系站长{email ? <>（<a href={`mailto:${email}`} style={{ color: 'var(--ac)' }}>{email}</a>）</> : ''}删除你的邮箱、账号与用量记录</li>
        <li><strong>删除已保存的命盘</strong>：可在排盘页自行删除任意一张已保存的命盘</li>
        <li><strong>清除本地数据</strong>：在浏览器里清除本站数据，即可删除暂存的出生信息、排盘设置和主题偏好</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>9. Cookie 与本地存储</h2>
      <p>本站使用 cookie 保持登录状态；使用浏览器本地存储保存主题偏好、排盘设置（如闰月口径）和登录前暂存的出生信息。对话记录不写入本地存储。你可在浏览器设置中清除，清除 cookie 后需要重新登录。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>10. 未成年人</h2>
      <p>本站内容面向 18 岁以上成年用户。未成年人请在监护人同意下使用，并不得将解读用于重大人生决策。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>11. 政策变更</h2>
      <p>本政策可能不定期更新。继续使用即表示同意更新后的版本。</p>
        <p style={{ marginTop: 48, fontSize: 12, color: 'var(--tx-3)' }}>
          <a href="/terms" style={{ color: 'var(--ac)' }}>服务条款</a> · <a href="/" style={{ color: 'var(--ac)' }}>返回首页</a>
        </p>
      </main>
    </>
  );
}
