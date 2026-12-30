import { expect, test } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { studySchema } from "../src/domain/study";
import { configure } from "../src/features/settings/model";
import { greeting, dailyPlan } from "../src/features/dashboard/personalization";
import { summarize } from "../src/features/dashboard/statistics";

test("greetings use the configured time zone and first name", () => {
  const now = new Date("2027-01-01T03:00:00Z");
  expect(greeting(now, "Asia/Jakarta", "Rani Dewi")).toBe("Selamat pagi, Rani");
  expect(greeting(now, "Asia/Jayapura")).toBe("Selamat siang");
  expect(greeting(now, "UTC")).toBe("Selamat malam");
  expect(greeting(now, "Pacific/Auckland")).toBe("Selamat sore");
});

function plan(today: string, seconds: number, prior = 0, streak = 0) {
  const data = newStudyData();
  data.settings.defaultWeeklyTargetMinutes = 420;
  return dailyPlan(today, {
    ...summarize(data, today, 7),
    daily: new Map([[today, { seconds, sessions: 1 }]]),
    week: prior + seconds,
    streak,
  });
}

test("credit today against a stable share, rounding only the result", () => {
  expect(plan("2027-01-04", 0).remaining).toBe(60);
  expect(plan("2027-01-04", 61).remaining).toBe(59);
  expect(plan("2027-01-04", 3600).remaining).toBe(0);
  expect(plan("2027-01-05", 600, 7200).remaining).toBe(40);
});
test("the final day takes the full balance and never goes negative", () => {
  expect(plan("2027-01-10", 0, 3600).remaining).toBe(360);
  expect(plan("2027-01-10", 600, 420 * 60).remaining).toBe(0);
});
test("Sunday-first weeks use the same start as the stats", () => {
  const data = newStudyData();
  data.settings.weekStartsOn = 0;
  const day = "2027-01-10";
  expect(dailyPlan(day, summarize(data, day, 30)).remaining).toBe(258);
});
test("streak guidance distinguishes pending, new and continued days", () => {
  expect(plan("2027-01-05", 0).message).toContain("Mulai");
  expect(plan("2027-01-05", 59, 60, 1).message).toContain("menjaga");
  expect(plan("2027-01-05", 60, 0, 1).message).toContain("pertama");
  expect(plan("2027-01-05", 60, 60, 2).message).toContain("2 hari");
});
test("avatar colors are validated before writes and on import", () => {
  const data = newStudyData();
  const save = (color: string) =>
    configure(data, {
      kind: "settings",
      action: "name",
      expected: data,
      color,
      name: "Rani",
    });
  expect(studySchema.parse(save("Biru")).settings.avatarColor).toBe("Biru");
  expect(() => save("red")).toThrow();
  expect(
    studySchema.safeParse({
      ...data,
      settings: { ...data.settings, avatarColor: "red" },
    }).success,
  ).toBe(false);
  expect(data.settings.avatarColor).toBeUndefined();
});
