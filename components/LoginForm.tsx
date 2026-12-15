"use client";

import { useFormStatus } from "react-dom";
import { requestLoginAction } from "@/app/login/actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      style={{
        padding: "10px 20px",
        background: "var(--ac)",
        color: "var(--tx-inv)",
        border: "none",
        borderRadius: "var(--r-sm)",
        fontSize: 14,
        cursor: pending ? "default" : "pointer",
        opacity: pending ? 0.6 : 1,
      }}
    >
      {pending ? "发送中…" : "发送登录链接"}
    </button>
  );
}

/** 邮箱登录表单；提交到服务端动作。 */
export function LoginForm({
  callbackUrl,
  autoFocus = false,
  children,
}: {
  callbackUrl: string;
  autoFocus?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <form action={requestLoginAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 13, color: "var(--tx-2)" }}>邮箱</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          maxLength={254}
          autoFocus={autoFocus}
          style={{
            padding: "10px 12px",
            background: "var(--bg-card)",
            color: "var(--tx-1)",
            border: "1px solid var(--bdr-heavy)",
            borderRadius: "var(--r-sm)",
            fontSize: 15,
          }}
        />
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Submit />
        {children}
      </div>
    </form>
  );
}
