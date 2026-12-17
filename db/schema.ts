import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

type AdapterAccountType = "oauth" | "oidc" | "email" | "webauthn";

// Auth.js tables: follow the @auth/drizzle-adapter default Postgres schema.
export const users = pgTable("user", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("emailVerified", { mode: "date" }),
  image: text("image"),
  status: text("status").$type<"active" | "disabled">().notNull().default("active"),
  dailyLimit: integer("dailyLimit"),
  /** 用户同意保存命盘的时间；空表示尚未同意。 */
  chartSaveConsentAt: timestamp("chartSaveConsentAt", { withTimezone: true }),
});

export const accounts = pgTable(
  "account",
  {
    userId: text("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [primaryKey({ columns: [account.provider, account.providerAccountId] })],
);

export const sessions = pgTable("session", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verificationToken",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

export const allowlist = pgTable("allowlist", {
  email: text("email").primaryKey(),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dailyUsage = pgTable(
  "daily_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
    /** Billed model calls today; never refunded (caps abort/retry spending). */
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

export const globalUsage = pgTable("global_usage", {
  day: text("day").primaryKey(),
  count: integer("count").notNull().default(0),
  /** Billed model calls today across everyone; never refunded. */
  attempts: integer("attempts").notNull().default(0),
});

export const loginAttempts = pgTable("login_attempts", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  ip: text("ip").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** In-flight AI call marker, one per user. Separate from daily_usage so it survives the Beijing midnight rollover. */
export const aiLock = pgTable("ai_lock", {
  userId: text("userId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  lockedAt: timestamp("lockedAt", { withTimezone: true }).notNull(),
});

/** 用户主动保存的命盘：每人至多 1 张本命盘（is_self）加若干常用盘。 */
export const savedCharts = pgTable(
  "saved_chart",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    isSelf: boolean("is_self").notNull().default(false),
    birth: jsonb("birth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("saved_chart_user_idx").on(t.userId),
    uniqueIndex("saved_chart_one_self_idx").on(t.userId).where(sql`${t.isSelf}`),
  ],
);
