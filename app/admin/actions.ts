"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/db/client";
import { AdminError, addAllowlist, removeAllowlist, setUserLimit, setUserStatus } from "@/lib/server/admin";
import { isAdmin } from "@/lib/server/allowlist";

function adminEmails(): string {
  return process.env.ADMIN_EMAILS ?? "";
}

/** 每个动作开头都校验：页面的 404 不是安全边界。 */
async function requireAdmin(): Promise<void> {
  const session = await auth();
  const email = session?.user?.email;
  if (!email || !isAdmin(email, adminEmails())) throw new Error("forbidden");
}

function back(params: Record<string, string> = {}): never {
  revalidatePath("/admin");
  const qs = new URLSearchParams(params).toString();
  redirect(`/admin${qs ? `?${qs}` : ""}`);
}

/** 运行 `fn`；被拒绝的输入以 `?error=<code>` 回到页面，而不是崩溃。 */
async function guarded(fn: () => Promise<Record<string, string> | void>): Promise<never> {
  let params: Record<string, string> = {};
  try {
    params = (await fn()) ?? {};
  } catch (e) {
    if (!(e instanceof AdminError)) throw e;
    params = { error: e.code };
  }
  return back(params);
}

export async function addAllowlistAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await guarded(async () => {
    const { added, invalid } = await addAllowlist(getDb(), String(formData.get("emails") ?? ""));
    return {
      added: String(added.length),
      invalid: invalid.slice(0, 5).map((s) => s.slice(0, 80)).join(" "),
      ...(invalid.length ? { invalidCount: String(invalid.length) } : {}),
    };
  });
}

export async function removeAllowlistAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await guarded(() => removeAllowlist(getDb(), String(formData.get("email") ?? ""), adminEmails()));
}

export async function setLimitAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await guarded(async () => {
    const raw = String(formData.get("limit") ?? "").trim();
    const limit = raw === "" ? null : Number(raw);
    await setUserLimit(getDb(), String(formData.get("userId") ?? ""), limit);
  });
}

export async function setStatusAction(formData: FormData): Promise<void> {
  await requireAdmin();
  await guarded(() =>
    setUserStatus(
      getDb(),
      String(formData.get("userId") ?? ""),
      String(formData.get("status") ?? "") as "active" | "disabled",
      adminEmails(),
    ),
  );
}
