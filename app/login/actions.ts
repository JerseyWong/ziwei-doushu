"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { getAuthAdapter } from "@/auth";
import { getDb } from "@/db/client";
import { sendLoginEmail, siteNameFrom } from "@/lib/server/loginEmail";
import { deliverLogin } from "@/lib/server/loginDelivery";
import { requestLogin, safeCallbackUrl } from "@/lib/server/loginRequest";

export async function requestLoginAction(formData: FormData): Promise<void> {
  const callbackUrl = safeCallbackUrl(String(formData.get("callbackUrl") ?? ""));
  const email = String(formData.get("email") ?? "");
  // 依赖 Vercel 用真实客户端 IP 覆盖 x-forwarded-for；换成其他代理时该头可被伪造。
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const result = await requestLogin(
    getDb(),
    {
      adminEmails: process.env.ADMIN_EMAILS ?? "",
      now: new Date(),
      // 令牌与邮件 I/O 推迟到响应之后，白名单内外的请求表现一致。
      send: async (to, cb) => {
        after(() =>
          deliverLogin(
            {
              db: getDb(),
              adapter: getAuthAdapter(),
              env: process.env,
              sendEmail: (toAddr, url) =>
                sendLoginEmail({
                  to: toAddr,
                  url,
                  apiKey: process.env.AUTH_RESEND_KEY,
                  from: process.env.EMAIL_FROM,
                  siteName: siteNameFrom(process.env),
                }),
            },
            to,
            cb,
          ),
        );
      },
    },
    { email, ip, callbackUrl },
  );

  if (result === "rate_limited") {
    redirect(`/login?error=rate_limited&callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }
  // sent_or_ignored 与 invalid_email 对访客表现相同。
  redirect("/login/sent");
}
