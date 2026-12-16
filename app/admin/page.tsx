import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { usageSummary } from "@/lib/server/admin";
import { isAdmin } from "@/lib/server/allowlist";
import { limitsFromEnv } from "@/lib/server/limits";
import { addAllowlistAction, removeAllowlistAction, setLimitAction, setStatusAction } from "./actions";

export const metadata: Metadata = { title: "管理 · 紫微命盘", robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  admin_protected: "管理员账号不能被移除或停用。",
  invalid_limit: "次数须为 0 到 1000 的整数。",
  invalid_status: "状态无效。",
  user_not_found: "找不到该用户。",
};

function one(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

const btn: React.CSSProperties = {
  background: "none",
  border: "none",
  color: "var(--ac)",
  cursor: "pointer",
  padding: 0,
  font: "inherit",
};
const cell: React.CSSProperties = { padding: "8px 10px", borderBottom: "1px solid var(--bdr)", textAlign: "left" };

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const session = await auth();
  const email = session?.user?.email;
  const { adminEmails, defaultLimit, globalLimit } = limitsFromEnv();
  if (!email || !isAdmin(email, adminEmails)) notFound();

  const sp = await searchParams;
  const { users, todayGlobal } = await usageSummary(getDb(), new Date());
  const error = one(sp.error);
  const added = one(sp.added);
  const invalid = one(sp.invalid);
  const invalidCount = one(sp.invalidCount);

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "64px 24px", color: "var(--tx-1)", lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 26, fontWeight: 600, marginBottom: 8 }}>管理</h1>
      <p style={{ color: "var(--tx-2)", marginBottom: 20 }}>维护可登录邮箱、每人每日次数与启用状态。次数按北京时间每日重置。</p>

      {(error || added) && (
        <p
          role="status"
          data-testid="admin-notice"
          style={{ color: error ? "var(--ji)" : "var(--lu)", marginBottom: 16 }}
        >
          {error ? (ERRORS[error] ?? "操作失败，请重试。") : `已添加 ${Number(added) || 0} 个邮箱。`}
          {!error && invalid && ` 无效 ${Number(invalidCount) || 1} 个：${invalid}`}
        </p>
      )}

      <p data-testid="global-usage" style={{ marginBottom: 20 }}>
        今日全站已用 {todayGlobal} / {globalLimit} 次
      </p>

      <form action={addAllowlistAction} style={{ display: "grid", gap: 8, marginBottom: 32, maxWidth: 480 }}>
        <label htmlFor="admin-emails">添加邮箱（可多个，用换行、逗号或空格分隔）</label>
        <textarea
          id="admin-emails"
          name="emails"
          rows={3}
          required
          placeholder="a@example.com"
          style={{ background: "var(--bg-1)", color: "var(--tx-1)", border: "1px solid var(--bdr-med)", borderRadius: "var(--r-sm)", padding: 8 }}
        />
        <button
          type="submit"
          style={{ background: "var(--ac)", color: "var(--bg-0)", border: "none", borderRadius: "var(--r-sm)", padding: "8px 16px", cursor: "pointer", justifySelf: "start" }}
        >
          添加
        </button>
      </form>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <caption style={{ position: "absolute", left: -9999 }}>用户与用量</caption>
          <thead>
            <tr>
              <th scope="col" style={cell}>邮箱</th>
              <th scope="col" style={cell}>状态</th>
              <th scope="col" style={cell}>每日次数（默认 {defaultLimit}）</th>
              <th scope="col" style={cell}>今日已用 / 上限</th>
              <th scope="col" style={cell}>近 7 天用量</th>
              <th scope="col" style={cell}>操作</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const admin = isAdmin(u.email, adminEmails);
              return (
                <tr key={u.email} data-testid={`row-${u.email}`}>
                  <th scope="row" style={{ ...cell, fontWeight: 400 }}>{u.email}</th>
                  <td style={cell}>
                    {admin ? "管理员" : !u.signedIn ? "待首次登录" : u.status === "disabled" ? "已停用" : "正常"}
                  </td>
                  <td style={cell}>
                    {u.userId ? (
                      <form action={setLimitAction} style={{ display: "flex", gap: 8 }}>
                        <input type="hidden" name="userId" value={u.userId} />
                        <input
                          type="number"
                          name="limit"
                          min={0}
                          max={1000}
                          step={1}
                          defaultValue={u.dailyLimit ?? ""}
                          placeholder={String(defaultLimit)}
                          aria-label="每日次数（留空为默认）"
                          style={{ width: 80, background: "var(--bg-1)", color: "var(--tx-1)", border: "1px solid var(--bdr-med)", borderRadius: "var(--r-xs)", padding: "2px 6px" }}
                        />
                        <button type="submit" style={btn}>保存</button>
                      </form>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td style={cell} data-testid={`today-${u.email}`}>
                    {u.today} / {u.dailyLimit ?? defaultLimit}
                  </td>
                  <td style={cell}>{u.last7Days}</td>
                  <td style={cell}>
                    <div style={{ display: "flex", gap: 12 }}>
                      {u.userId && !admin && (
                        <form action={setStatusAction}>
                          <input type="hidden" name="userId" value={u.userId} />
                          <input type="hidden" name="status" value={u.status === "disabled" ? "active" : "disabled"} />
                          <button type="submit" style={btn}>{u.status === "disabled" ? "启用" : "停用"}</button>
                        </form>
                      )}
                      {!admin && (
                        <form action={removeAllowlistAction}>
                          <input type="hidden" name="email" value={u.email} />
                          <button type="submit" style={{ ...btn, color: "var(--ji)" }}>移除</button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
