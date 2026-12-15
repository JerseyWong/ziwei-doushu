export type Limits = { defaultLimit: number; globalLimit: number; adminEmails: string };

function positiveInt(raw: string | undefined, fallback: number): number {
  const s = (raw ?? "").trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

/** 从环境变量读默认额度：DAILY_MESSAGE_LIMIT（20）、GLOBAL_DAILY_LIMIT（500）、ADMIN_EMAILS。 */
export function limitsFromEnv(env: Record<string, string | undefined> = process.env): Limits {
  return {
    defaultLimit: positiveInt(env.DAILY_MESSAGE_LIMIT, 20),
    globalLimit: positiveInt(env.GLOBAL_DAILY_LIMIT, 500),
    adminEmails: env.ADMIN_EMAILS ?? "",
  };
}
