import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { getDb } from "@/db/client";
import { accounts, sessions, users, verificationTokens } from "@/db/schema";
import { canSignIn } from "@/lib/server/allowlist";
import { sendLoginEmail, siteNameFrom } from "@/lib/server/loginEmail";
import { MAGIC_LINK_MAX_AGE } from "@/lib/server/magicLink";

const THIRTY_DAYS = 30 * 24 * 60 * 60;

export function getAuthAdapter() {
  return DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  });
}

// Config is built lazily (per call) so importing this module never needs DATABASE_URL.
// Login links are issued by requestLogin (lib/server/magicLink.ts); Auth.js's own
// /api/auth/signin/* endpoints are blocked in the route handler.
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: getAuthAdapter(),
  session: { strategy: "database", maxAge: THIRTY_DAYS },
  providers: [
    Resend({
      apiKey: process.env.AUTH_RESEND_KEY,
      from: process.env.EMAIL_FROM,
      maxAge: MAGIC_LINK_MAX_AGE,
      async sendVerificationRequest({ identifier, url, provider }) {
        await sendLoginEmail({
          to: identifier,
          url,
          apiKey: provider.apiKey,
          from: provider.from,
          siteName: siteNameFrom(process.env),
        });
      },
    }),
  ],
  pages: { signIn: "/login", verifyRequest: "/login/sent", error: "/login" },
  callbacks: {
    // Second line of defence: runs when the link is clicked (and on any verification request).
    async signIn({ user }) {
      return canSignIn(getDb(), user.email ?? "", process.env.ADMIN_EMAILS ?? "");
    },
  },
}));
