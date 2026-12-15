"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signOutAction } from "@/app/actions";

export const QUOTA_REFRESH_EVENT = "ziwei:quota-refresh";

/** 通知所有已挂载的 AuthBadge 重新读取 /api/quota。 */
export function refreshQuota(): void {
  window.dispatchEvent(new Event(QUOTA_REFRESH_EVENT));
}

type Quota = { loggedIn: false } | { loggedIn: true; remaining: number; limit: number; isAdmin: boolean };

const linkStyle: React.CSSProperties = { color: "var(--tx-2)", textDecoration: "none" };

/** 页头右上角：未登录显示「登录」；登录后显示今日剩余次数、退出，管理员另有「管理」。 */
export function AuthBadge() {
  const [quota, setQuota] = useState<Quota | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetch("/api/quota", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<Quota>) : null))
        .then((q) => {
          if (alive && q) setQuota(q);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener(QUOTA_REFRESH_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(QUOTA_REFRESH_EVENT, load);
    };
  }, []);

  if (!quota) return null;
  return (
    <div
      data-testid="auth-badge"
      aria-live="polite"
      style={{
        position: "fixed",
        top: 8,
        right: 12,
        zIndex: 40,
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontSize: 12,
        padding: "4px 10px",
        borderRadius: "var(--r-pill)",
        background: "var(--bg-1)",
        border: "1px solid var(--bdr)",
        color: "var(--tx-2)",
      }}
    >
      {quota.loggedIn ? (
        <>
          <span>今日剩余 {quota.remaining} 次</span>
          {quota.isAdmin && (
            <Link href="/admin" style={{ ...linkStyle, color: "var(--ac)" }}>
              管理
            </Link>
          )}
          <form action={signOutAction} style={{ display: "inline" }}>
            <button type="submit" style={{ ...linkStyle, background: "none", border: "none", padding: 0, font: "inherit", cursor: "pointer" }}>
              退出
            </button>
          </form>
        </>
      ) : (
        <Link href="/login" style={{ ...linkStyle, color: "var(--ac)" }}>
          登录
        </Link>
      )}
    </div>
  );
}
