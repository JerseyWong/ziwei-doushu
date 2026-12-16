import { connection } from 'next/server';
import { contactEmail } from '@/lib/server/contact';

export const metadata = { title: '服务条款 · 紫微命盘', description: '紫微命盘服务条款与用户协议' };

export default async function TermsPage() {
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
        <h1 style={{ fontSize: 28, fontWeight: 600, marginBottom: 8 }}>服务条款</h1>
        <p style={{ fontSize: 12, color: 'var(--tx-3)', marginBottom: 32 }}>最后更新：2026年12月</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>1. 服务概述</h2>
      <p>紫微命盘（以下简称“本站”）提供紫微斗数排盘、命盘分析和 AI 对话。命盘分析的文字来自 <a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>紫微斗数开源解读数据集 v5.0</a>（885,360 张命盘 × 13 维，1950–2050；来源：Ouranic（<a href="https://ouranic.cn" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>ouranic.cn</a> / <a href="https://ouranic.ai" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>ouranic.ai</a>）· <a href="https://github.com/Renhuai123/ziwei-doushu" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>https://github.com/Renhuai123/ziwei-doushu</a>；作者：王多鱼AI；许可：<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>CC BY 4.0</a>），命盘分析面板按原文展示，未改写；引用的倪海厦老师《天纪》原话按 CC BY-NC-SA 4.0 许可使用。AI 对话由 Google Gemini 模型生成。</p>
      <p>本站所有内容<strong>仅供参考，不构成任何医疗、投资、法律、心理咨询或人生重大决策建议</strong>。AI 的回答可能出错或与命盘不符，请自行判断。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>2. 账号与使用</h2>
      <ul style={{ paddingLeft: 24 }}>
        <li>使用邮箱登录，仅限站长白名单内的邮箱；命盘分析和 AI 对话需要登录，排盘本身无需登录</li>
        <li>AI 对话默认每人每天 20 次，全站每天另有总上限，按北京时间 0 点重置；站长可调整个人上限或停用账号，具体以页面显示的剩余次数为准</li>
        <li>仅出于合法、个人参考目的使用本站</li>
        <li>提交的出生信息应真实有效；因信息错误导致的解读偏差，本站不承担责任</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>3. 禁止行为</h2>
      <ul style={{ paddingLeft: 24 }}>
        <li>通过爬虫、自动化脚本、批量调用接口等手段抓取本站内容或消耗额度</li>
        <li>扰乱本站正常运行，或绕过登录与用量限制</li>
        <li>输入违法内容，或诱导 AI 输出违法、有害内容</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>4. 内容许可</h2>
      <p>本站代码以 MIT 许可开源。命盘分析数据为紫微斗数开源解读数据集 v5.0，遵循 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>CC BY 4.0</a>，转用时请按协议署名：来源 Ouranic（https://ouranic.cn / https://ouranic.ai）· https://github.com/Renhuai123/ziwei-doushu，作者 王多鱼AI。倪师原话遵循 CC BY-NC-SA 4.0（署名、非商用、相同方式共享）。详见仓库中的许可文件。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>5. 免责声明</h2>
      <p>紫微斗数是传统文化，本站不保证内容 100% 准确。命运受多种因素共同影响，本站输出仅作为认识自我的参考，请理性看待，不应过度依赖任何单一命理判断。因使用本站内容产生的任何后果，本站不承担法律责任。</p>
      <p>如你在使用中感到情绪低落或有伤害自己的想法，请不要依赖本站，及时联系身边的亲友或当地心理援助热线、专业机构。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>6. 服务变更与终止</h2>
      <p>本站保留随时调整、暂停或终止部分或全部服务的权利。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>7. 法律适用</h2>
      <p>本条款适用中华人民共和国法律。</p>

      <h2 style={{ fontSize: 18, marginTop: 32, marginBottom: 12 }}>8. 联系方式</h2>
      <p>如有疑问，请发邮件联系站长{email ? <>：<a href={`mailto:${email}`} style={{ color: 'var(--ac)' }}>{email}</a></> : '。'}</p>
        <p style={{ marginTop: 48, fontSize: 12, color: 'var(--tx-3)' }}>
          <a href="/privacy" style={{ color: 'var(--ac)' }}>隐私政策</a> · <a href="/" style={{ color: 'var(--ac)' }}>返回首页</a>
        </p>
      </main>
    </>
  );
}
