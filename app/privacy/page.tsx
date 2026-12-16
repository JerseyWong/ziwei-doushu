export const metadata = { title: '隐私政策 · 紫微命盘', description: '紫微命盘隐私政策' };

export default function PrivacyPage() {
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
        <p style={{ fontSize: 12, color: 'var(--tx-3)', marginBottom: 32 }}>最后更新：2026年12月</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>1. 我们保存什么</h2>
      <p>本站用<strong>邮箱</strong>登录（邮箱里的一次性登录链接，没有密码，也无需提供其他账号信息）。服务器上只保存三类信息：</p>
      <ul style={{ paddingLeft: 24 }}>
        <li><strong>邮箱</strong>：用于登录和白名单核对</li>
        <li><strong>用量次数</strong>：你每天用了几次 AI 对话，以及全站当天的总次数</li>
        <li><strong>登录记录</strong>：登录请求的邮箱、IP 地址与时间，用于防刷，定期清理</li>
      </ul>
      <p>此外，调用是否成功、错误类别、耗时和用掉的 token 数会被记录用于运维；<strong>不记录你的提问内容、AI 回答内容和出生信息</strong>。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>2. 出生信息</h2>
      <p>出生信息只在你发起命盘分析或 AI 对话的那一次请求里使用，用完即丢，<strong>服务器不保存</strong>。为方便使用，它可能暂存在你自己的浏览器里（例如点登录前先暂存，登录回来后恢复命盘，恢复后即删除），不会上传到服务器长期保留。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>3. 对话记录</h2>
      <p>你与 AI 的对话记录只存在你自己的浏览器里，服务器上没有副本，所以换设备、换浏览器或清除浏览器数据后就看不到了。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>4. 命盘分析的数据来源</h2>
      <p>命盘分析的文字来自 <a href="https://ouranic.cn" style={{ color: 'var(--ac)' }}>Ouranic</a> 开源数据集（许可：CC BY 4.0，需署名 Ouranic）。引用的倪海厦老师《天纪》原话按 CC BY-NC-SA 4.0 许可使用。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>5. AI 解读</h2>
      <p>AI 对话由 Google Gemini 模型生成。为生成回答，你的提问、对话上下文以及由出生信息起出的盘面材料会在该次请求中发送给模型服务方，用于生成当次回答。AI 的解读可能出错，<strong>仅供参考</strong>，不构成医疗、投资、法律、心理咨询或重大人生决策建议。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>6. 第三方服务</h2>
      <p>除以下情形外，我们不会向第三方共享你的个人信息：</p>
      <ul style={{ paddingLeft: 24 }}>
        <li>邮件服务商：发送登录链接</li>
        <li>云服务与数据库服务商（Vercel、Neon）：技术承载，存放邮箱和用量次数</li>
        <li>Google Gemini：生成 AI 回答（见第 5 条）</li>
        <li>司法机关或政府部门基于法律法规的合法要求</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>7. 用量限制</h2>
      <p>为控制成本，每位用户每天最多 20 次 AI 对话，全站每天最多 500 次，均按北京时间 0 点重置。命盘分析本身不占用次数。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>8. 你的权利</h2>
      <ul style={{ paddingLeft: 24 }}>
        <li><strong>删除</strong>：可联系站长删除你的邮箱和用量记录</li>
        <li><strong>清除本地数据</strong>：在浏览器里清除本站数据，即可删除暂存的出生信息和对话记录</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>9. Cookie 与本地存储</h2>
      <p>本站使用 cookie 保持登录状态，使用浏览器本地存储保存主题偏好、暂存的出生信息和对话记录。你可在浏览器设置中清除，清除后需要重新登录。</p>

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
