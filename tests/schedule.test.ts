import { calendarFile } from "../src/features/schedule/ics";
import { it, expect } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { scheduleSchema, type Schedule } from "../src/domain/study";
import { changeSchedule } from "../src/features/schedule/change";
import {
  due,
  googleUrl,
  occurs,
  startAt,
} from "../src/features/schedule/calendar";
import { exportBackup, importBackup } from "../src/storage/backup";

const s: Schedule = {
  id: "00000000-0000-4000-8000-000000000123",
  subject: "UTBK & 中文",
  categoryId: "utbk",
  date: "2026-01-31",
  time: "00:05",
  minutes: 60,
  repeat: "once",
  until: null,
  reminder: 15,
};
const zone = "Asia/Jakarta";
it("reads old data and round trips plans without adding completed time", () => {
  const raw = JSON.parse(exportBackup(newStudyData()));
  delete raw.schedules;
  const data = importBackup(JSON.stringify(raw));
  expect(data.schedules).toEqual([]);
  const next = changeSchedule(data, {
    kind: "schedule",
    expected: data,
    value: s,
  });
  expect(importBackup(exportBackup(next)).schedules).toEqual([s]);
  expect(next.sessions).toEqual([]);
  expect(() =>
    changeSchedule(next, { kind: "schedule", expected: data, value: s }),
  ).toThrow();
  expect(
    changeSchedule(next, {
      kind: "schedule",
      expected: next,
      value: null,
      original: next.schedules[0],
    }),
  ).toEqual(data);
});
it.each([
  { time: "24:01" },
  { time: "13:00:01" },
  { minutes: 0 },
  { reminder: 65 },
  { repeat: "monthly", until: "2026-01-30" },
  { until: "2026-12-31" },
])("rejects invalid schedule %o", (values) => {
  expect(scheduleSchema.safeParse({ ...s, ...values }).success).toBe(false);
});
it("matches once, daily and weekly with inclusive boundaries", () => {
  expect(occurs(s, s.date)).toBe(true);
  expect(occurs(s, "2026-02-01")).toBe(false);
  expect(occurs({ ...s, repeat: "daily" }, "2026-02-01")).toBe(true);
  const w: Schedule = { ...s, repeat: "weekly", until: "2026-02-07" };
  expect(
    ["2026-01-24", "2026-02-01", "2026-02-07", "2026-02-14"].map((d) =>
      occurs(w, d),
    ),
  ).toEqual([false, false, true, false]);
});
it("skips missing dates and resumes on the original day", () => {
  const monthly: Schedule = { ...s, repeat: "monthly" };
  expect(occurs(monthly, "2026-02-28")).toBe(false);
  expect(occurs(monthly, "2026-03-31")).toBe(true);
  const yearly: Schedule = { ...s, date: "2024-02-29", repeat: "yearly" };
  expect(occurs(yearly, "2025-03-01")).toBe(false);
  expect(occurs(yearly, "2028-02-29")).toBe(true);
});
it("handles cross-midnight reminders and no reminder", () => {
  const now = new Date("2026-01-30T16:50Z");
  expect(due(s, zone, now)[0]?.date).toBe(s.date);
  expect(due(s, zone, new Date(+now - 1))).toEqual([]);
  expect(due({ ...s, reminder: null }, zone, now)).toEqual([]);
  expect(
    due({ ...s, reminder: 0 }, zone, new Date("2026-01-30T17:05Z")),
  ).toHaveLength(1);
  expect(due(s, zone, new Date("2026-01-30T17:06Z"))).toEqual([]);
});
it("skips DST gaps and preserves local time across transitions", () => {
  const plan = { ...s, time: "02:30" };
  expect(startAt(plan, "America/New_York", "2026-03-08")).toBeNull();
  expect(
    startAt(plan, "America/New_York", "2026-03-09")?.toInstant().toString(),
  ).toBe("2026-03-09T06:30:00Z");
});
it("uses UTC instants and includes the last day in Google Calendar", () => {
  const url = new URL(
    googleUrl({ ...s, repeat: "monthly", until: "2026-03-31" }, zone)!,
  );
  expect(url.origin).toBe("https://calendar.google.com");
  expect(url.searchParams.get("text")).toBe(s.subject);
  expect(url.searchParams.get("dates")).toBe(
    "20260130T170500Z/20260130T180500Z",
  );
  expect(url.searchParams.get("recur")).toBe(
    "RRULE:FREQ=MONTHLY;UNTIL=20260331T165959Z",
  );
  expect(googleUrl(s, zone)).not.toContain("recur");
});
it("exports alarm and timezone, folds UTF-8 and escapes line breaks", () => {
  const ics = calendarFile(
    { ...s, subject: "中文".repeat(30) + "\nEND:VEVENT", repeat: "yearly" },
    zone,
  );
  expect(ics).toContain("DTSTART;TZID=Asia/Jakarta:20260131T000500");
  expect(ics).toContain("TRIGGER:-PT15M");
  expect(ics).toContain("RRULE:FREQ=YEARLY");
  expect(
    ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75),
  ).toBe(true);
  expect(ics.match(/\r\nEND:VEVENT/g)).toHaveLength(1);
  expect(calendarFile({ ...s, reminder: null }, zone)).not.toContain("VALARM");
});

it("includes DST rules and both overlapping reminders", () => {
  const plan: Schedule = { ...s, repeat: "daily", reminder: 1440 };
  const ics = calendarFile(plan, "America/New_York");
  expect(ics).toContain("BEGIN:VTIMEZONE");
  expect(ics).toContain("BEGIN:DAYLIGHT");
  expect(ics).toContain("DTSTART;TZID=America/New_York:");
  expect(due(plan, zone, new Date("2026-01-30T17:05:10Z"))).toHaveLength(2);
});
