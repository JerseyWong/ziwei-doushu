function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 站点名：读 SITE_NAME，缺省「紫微命盘」。 */
export function siteNameFrom(env: Record<string, string | undefined>): string {
  return env.SITE_NAME || "紫微命盘";
}

/** 纯文本登录邮件（无追踪、无图片）。 */
export function buildLoginEmail(siteName: string, url: string) {
  return {
    subject: `登录 ${siteName}`,
    text: `点击下面的链接登录 ${siteName}：\n\n${url}\n\n链接 1 小时内有效，如非本人操作请忽略。`,
    html: `<p>点击下面的链接登录 ${esc(siteName)}：</p><p><a href="${esc(url)}">登录</a></p><p>链接 1 小时内有效，如非本人操作请忽略。</p>`,
  };
}

/** 通过 Resend HTTP API 发送登录邮件。 */
export async function sendLoginEmail(opts: {
  to: string;
  url: string;
  apiKey: string | undefined;
  from: string | undefined;
  siteName: string;
}): Promise<void> {
  const { subject, text, html } = buildLoginEmail(opts.siteName, opts.url);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: opts.from, to: opts.to, subject, text, html }),
  });
  if (!res.ok) throw new Error(`Resend error: ${res.status}`);
}
