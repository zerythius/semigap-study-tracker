import { it, expect } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { studySchema, type StudyData } from "../src/domain/study";
import { analyze, countdown } from "../src/features/dashboard/insights";
import { localDay, summarize } from "../src/features/dashboard/statistics";
import { configure, SettingsError } from "../src/features/settings/model";
import { exportBackup, importBackup } from "../src/storage/backup";

it("counts calendar dates in the study zone and never returns negative days", () => {
  const instant = new Date("2027-04-19T17:00:00Z");
  expect(countdown("2026-12-20").days).toBe(121);
  expect(countdown(localDay(instant, "Asia/Jakarta")).label).toBe("Hari ini");
  expect(countdown(localDay(instant, "UTC")).days).toBe(1);
  expect(countdown("2027-04-29").label).toBe("Sedang berlangsung");
  expect(countdown("2027-04-30")).toMatchObject({
    days: 0,
    label: "Telah selesai",
  });
  expect(countdown("2027-04-21", "2027-04-25").days).toBe(4);
  expect(countdown("2027-04-26", "2027-04-25").label).toBe("Telah selesai");
});
it("preserves the date during backup and resets cleanly to the legacy shape", () => {
  const old = newStudyData();
  const cmd = { kind: "settings", action: "exam", expected: old } as const;
  const next = configure(old, { ...cmd, date: "2027-04-29" });
  expect(importBackup(exportBackup(next)).settings.utbk2027Date).toBe(
    "2027-04-29",
  );
  expect(configure(next, { ...cmd, expected: next })).toStrictEqual(old);
  expect(() => configure(next, cmd)).toThrow(SettingsError);
});
it.each(["2027-04-19", "2027-04-30", "2027-02-29", ""])(
  "rejects invalid exam date %s on save and import",
  (date) => {
    const data = newStudyData();
    expect(() =>
      configure(data, {
        kind: "settings",
        action: "exam",
        expected: data,
        date,
      }),
    ).toThrow(SettingsError);
    data.settings.utbk2027Date = date;
    expect(studySchema.safeParse(data).success).toBe(false);
  },
);

const today = "2027-01-01";
function sample(rows: [string, number, string?][]) {
  const data = newStudyData();
  data.sessions = rows.map(([date, durationSeconds, startedAt]) => ({
    date,
    durationSeconds,
    startedAt,
    id: crypto.randomUUID(),
    source: "stopwatch",
    categoryId: "utbk",
    subject: "Math",
    notes: "",
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-01T00:00:00Z",
  }));
  return studySchema.parse(data);
}
function stats(data: StudyData) {
  return analyze(data, today, summarize(data, today, 7).daily);
}

it("zero fills six calendar months, skipping future dates and older months", () => {
  const data = sample([
    ["2026-07-31", 120],
    ["2026-08-01", 60],
    ["2026-12-31", 30],
    [today, 15],
    [today, 45],
    ["2027-01-02", 60],
  ]);
  const { months, days } = stats(data);
  expect(months.map((m) => m.seconds)).toEqual([60, 0, 0, 0, 30, 60]);
  expect(months[5]).toMatchObject({ date: today, sessions: 2 });
  expect(days).toHaveLength(84);
  expect(days[77].date).toBe("2026-12-28");
  expect(days[82].seconds).toBe(0);
  data.settings.weekStartsOn = 0;
  expect(stats(data).days[77].date).toBe("2026-12-27");
});
it("matches heatmap thresholds and preserves a short session", () => {
  const data = sample([
    ["2026-12-29", 1],
    ["2026-12-30", 1800],
    ["2026-12-31", 3600],
    [today, 7200],
  ]);
  expect(
    stats(data)
      .days.slice(77, 82)
      .map((d) => d.level),
  ).toEqual([0, 1, 2, 3, 4]);
});
it("groups the last 30 logged days by actual local start hour, excluding untimed rows", () => {
  const data = sample([
    ["2026-12-02", 300],
    ["2026-12-03", 180, "2026-12-02T17:00:00Z"],
    [today, 5400, "2027-01-01T00:59:00+07:00"],
    [today, 60],
    ["2027-01-02", 60],
  ]);
  const { hours, missing } = stats(data);
  expect(hours).toHaveLength(24);
  expect(hours[0]).toMatchObject({ sessions: 2, seconds: 5580 });
  expect(missing).toBe(1);
  data.settings.timezone = "UTC";
  expect(stats(data).hours[17].seconds).toBe(5580);
});
