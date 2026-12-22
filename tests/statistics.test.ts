import { it, expect } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import {
  localDay,
  shift,
  summarize,
  duration,
} from "../src/features/dashboard/statistics";

const today = "2026-01-01";
function fixture(rows: [number, number][]) {
  const data = newStudyData();
  data.sessions = rows.map(([offset, durationSeconds]) => ({
    id: crypto.randomUUID(),
    date: shift(today, offset),
    durationSeconds,
    categoryId: "utbk",
    subject: "Math",
    notes: "",
    source: "stopwatch",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  return data;
}
it("uses the configured zone across midnight", () => {
  const instant = new Date("2025-12-31T17:00:00Z");
  expect(localDay(instant, "Asia/Jakarta")).toBe(today);
  expect(localDay(instant, "UTC")).toBe("2025-12-31");
  expect(shift("2024-03-01", -1)).toBe("2024-02-29");
});
it("splits calendar periods and excludes future dates", () => {
  const data = fixture([
    [-4, 60],
    [-3, 120],
    [0, 180],
    [1, 3600],
  ]);
  expect(summarize(data, today, 7)).toMatchObject({
    week: 300,
    month: 180,
    count: 2,
    total: 360,
    start: "2025-12-29",
  });
  data.settings.weekStartsOn = 0;
  data.weeklyGoals.push({
    id: "a",
    weekStart: "2025-12-28",
    targetMinutes: 5,
    updatedAt: new Date().toISOString(),
  });
  expect(summarize(data, today, 7)).toMatchObject({
    week: 360,
    target: 300,
    count: 3,
  });
});
it("respects rolling boundaries, includes archived categories and fills gaps", () => {
  const data = fixture([
    [-30, 100],
    [-29, 60],
    [-7, 60],
    [-6, 120],
    [0, 180],
  ]);
  data.categories[0].isArchived = true;
  const seven = summarize(data, today, 7);
  expect(seven.days).toHaveLength(7);
  expect(seven.days[1]).toMatchObject({ seconds: 0, sessions: 0 });
  expect(seven.total).toBe(300);
  expect(summarize(data, today, 30).total).toBe(420);
});
it("counts consecutive qualifying days including short sessions combined", () => {
  const data = fixture([
    [-4, 60],
    [-2, 60],
    [-1, 30],
    [-1, 30],
    [0, 59],
  ]);
  expect(summarize(data, today, 7).streak).toBe(2);
  data.sessions.at(-1)!.durationSeconds++;
  expect(summarize(data, today, 7).streak).toBe(3);
  expect(summarize(data, shift(today, 2), 7).streak).toBe(0);
});
it("never truncates a streak at the chart boundary", () => {
  expect(
    summarize(fixture(Array.from({ length: 35 }, (_, i) => [-i, 60])), today, 7)
      .streak,
  ).toBe(35);
});
it("starts empty and formats short durations", () => {
  expect(summarize(newStudyData(), today, 7)).toMatchObject({
    week: 0,
    month: 0,
    target: 108000,
    streak: 0,
    total: 0,
  });
  expect(duration(30)).toBe("30 dtk");
  expect(duration(5400)).toBe("1 jam 30 mnt");
  expect(duration(5400, true)).toBe("1j 30m");
  expect(duration(3600, true)).toBe("1j");
  expect(duration(600, true)).toBe("10m");
});
