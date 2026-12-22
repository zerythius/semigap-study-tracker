import { afterEach, expect, it, vi } from "vitest";
import {
  backupNotice,
  noticeKinds,
  notices,
} from "../src/domain/backup-notices";
import { receiptMode, receiptPayload } from "../src/server/receipts";

afterEach(() => vi.unstubAllEnvs());

it.each(noticeKinds)(
  "renders the %s notice as self-contained Indonesian HTML and plain text",
  (kind) => {
    const { subject, html, text } = backupNotice(kind);
    expect(html).toContain('lang="id"');
    for (const value of [
      notices[kind].title,
      notices[kind].body,
      notices[kind].next,
      "Zeryth Labs",
    ]) {
      expect(text).toContain(value);
      expect(html).toContain(value);
    }
    expect(html).toContain(subject);
    expect(html).not.toMatch(/<script|<img|href=|src=|https?:/i);
  },
);

it("fails closed on incomplete config, unknown modes and production", () => {
  vi.stubEnv("NEXT_PUBLIC_SEMIGAP_PLATFORM", "managed");
  vi.stubEnv("NEXT_PUBLIC_SEMIGAP_R2", "enabled");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SEMIGAP_RECEIPTS", "resend");
  vi.stubEnv("RESEND_API_KEY", undefined);
  expect(receiptMode()).toBe("off");
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("SEMIGAP_MAIL_FROM", "test@example.test");
  vi.stubEnv("SEMIGAP_RECEIPTS", "unknown");
  expect(receiptMode()).toBe("off");
  vi.stubEnv("SEMIGAP_RECEIPTS", "resend");
  expect(receiptMode()).toBe("resend");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(receiptMode()).toBe("off");
});

it("only accepts single, validated sender and recipient addresses", () => {
  expect(() =>
    receiptPayload("sender@example.test", "one@example.test,two@example.test"),
  ).toThrow();
  expect(() => receiptPayload("invalid", "one@example.test")).toThrow();
});
