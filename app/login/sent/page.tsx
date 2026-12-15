import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "请查收邮件 · 紫微命盘", robots: { index: false } };

export default function LoginSentPage() {
  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: "80px 24px", color: "var(--tx-1)", lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600, marginBottom: 8 }}>请查收邮件</h1>
      <p style={{ color: "var(--tx-2)" }}>如果该邮箱已获邀请，登录链接会在几分钟内送达。</p>
      <p style={{ color: "var(--tx-3)", fontSize: 13 }}>没收到？请检查垃圾邮件，或稍后重试。</p>
      <p style={{ marginTop: 24 }}>
        <Link href="/" style={{ color: "var(--ac-dim)" }}>
          返回首页
        </Link>
      </p>
    </main>
  );
}
