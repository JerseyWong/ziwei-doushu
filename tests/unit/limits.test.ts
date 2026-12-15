import { expect, test } from "vitest";
import { limitsFromEnv } from "@/lib/server/limits";

test("defaults", () => {
  expect(limitsFromEnv({})).toEqual({ defaultLimit: 20, globalLimit: 500, adminEmails: "" });
});
test("valid and invalid values", () => {
  expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "5", GLOBAL_DAILY_LIMIT: "100", ADMIN_EMAILS: "a@x.com" })).toEqual({
    defaultLimit: 5,
    globalLimit: 100,
    adminEmails: "a@x.com",
  });
  expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "abc", GLOBAL_DAILY_LIMIT: "" })).toMatchObject({
    defaultLimit: 20,
    globalLimit: 500,
  });
  expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "-3", GLOBAL_DAILY_LIMIT: "1.5" })).toMatchObject({
    defaultLimit: 20,
    globalLimit: 500,
  });
});

test("0 is accepted (kill switch)", () => {
  expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "0" }).defaultLimit).toBe(0);
  expect(limitsFromEnv({ GLOBAL_DAILY_LIMIT: "0" }).globalLimit).toBe(0);
});
