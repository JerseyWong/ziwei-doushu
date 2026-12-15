import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";
import { safeCallbackUrl } from "@/lib/server/loginRequest";

export const metadata: Metadata = { title: "登录 · 紫微命盘", robots: { index: false } };

// Auth.js 带 ?error=… 跳回此页（Verification=链接过期或已用，AccessDenied=被 signIn 回调拒绝）；
// 本站动作使用 rate_limited。
const ERROR_TEXT: Record<string, string> = {
  rate_limited: "尝试次数过多，请一小时后再试。",
  Verification: "登录链接已失效或已被使用，请重新获取。",
  AccessDenied: "该邮箱暂无登录权限。",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);
  const error = sp.error ? (ERROR_TEXT[sp.error] ?? "登录出错，请重试。") : null;
  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: "80px 24px", color: "var(--tx-1)", lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600, marginBottom: 8 }}>登录</h1>
      <p style={{ color: "var(--tx-2)", marginBottom: 24 }}>输入受邀邮箱，我们会发送一次性登录链接。</p>
      {error && (
        <p role="alert" style={{ color: "var(--ji)", marginBottom: 16 }}>
          {error}
        </p>
      )}
      <LoginForm callbackUrl={callbackUrl} autoFocus />
      <p style={{ marginTop: 24, fontSize: 13 }}>
        <Link href="/" style={{ color: "var(--tx-3)" }}>
          返回首页
        </Link>
      </p>
    </main>
  );
}
