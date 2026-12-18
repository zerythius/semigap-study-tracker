import { it, expect } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import {
  configure,
  SettingsError,
  weekOf,
} from "../src/features/settings/model";
import { summarize } from "../src/features/dashboard/statistics";
import { transition } from "../src/features/timer/model";
import { importBackup } from "../src/storage/backup";

const now = new Date("2026-12-20T17:00:00Z");
const data = newStudyData();
const goal = {
  kind: "settings",
  action: "goal",
  week: "2026-12-21",
  minutes: 750,
  expected: data,
  repeat: false,
} as const;
const active = transition(data, {
  kind: "timer",
  action: "start",
  now: now.getTime(),
  setup: {
    mode: "pomodoro",
    categoryId: "utbk",
    subject: "Math",
    phase: "focus",
  },
});

it("uses the local calendar and configured first day", () => {
  expect(weekOf(data, now)).toBe("2026-12-21");
  const alternate = newStudyData();
  alternate.settings.timezone = "UTC";
  expect(weekOf(alternate, now)).toBe("2026-12-14");
  alternate.settings.weekStartsOn = 0;
  expect(weekOf(alternate, now)).toBe("2026-12-20");
});
it("changes only this week unless explicitly repeated", () => {
  const next = configure(data, goal, now);
  expect(summarize(next, goal.week, 7).target).toBe(750 * 60);
  expect(summarize(next, "2026-12-28", 7).target).toBe(1800 * 60);
  const updated = configure(
    next,
    { ...goal, expected: next, minutes: 600, repeat: true },
    now,
  );
  expect(updated.weeklyGoals).toHaveLength(1);
  expect(updated.weeklyGoals[0].id).toBe(next.weeklyGoals[0].id);
  expect(summarize(updated, "2026-12-28", 7).target).toBe(600 * 60);
});
it.each([0, 10081, 1.5])("rejects invalid weekly minutes %s", (minutes) => {
  expect(() => configure(data, { ...goal, minutes }, now)).toThrow(
    SettingsError,
  );
});
it("preserves prior goals and rejects a stale week", () => {
  const first = configure(data, goal, now);
  const later = new Date("2026-12-29T01:00:00Z");
  expect(() => configure(first, { ...goal, expected: first }, later)).toThrow(
    SettingsError,
  );
  const next = configure(
    first,
    { ...goal, expected: first, week: "2026-12-28", minutes: 1000 },
    later,
  );
  expect(next.weeklyGoals[0]).toEqual(first.weeklyGoals[0]);
});
it("keeps the current timer intact and blocks archiving its category", () => {
  const cmd = {
    kind: "settings",
    action: "preferences",
    expected: active,
    values: { ...data.settings, pomodoroMinutes: 45 },
  } as const;
  expect(configure(active, cmd).activeTimer?.plannedSeconds).toBe(1500);
  expect(() =>
    configure(active, {
      kind: "settings",
      action: "category",
      expected: active,
      category: { ...active.categories[0], isArchived: true },
    }),
  ).toThrow(SettingsError);
  expect(() =>
    configure(active, {
      ...cmd,
      values: { ...cmd.values, shortBreakMinutes: 0 },
    }),
  ).toThrow(SettingsError);
});
it("preserves category IDs and rejects normalized duplicates", () => {
  const category = { ...data.categories[0], name: " UTBK Baru " };
  const cmd = {
    kind: "settings",
    action: "category",
    expected: data,
    category,
  } as const;
  expect(configure(data, cmd).categories[0]).toEqual({
    ...category,
    name: "UTBK Baru",
  });
  expect(() =>
    configure(data, { ...cmd, category: { ...category, name: " kuLiah " } }),
  ).toThrow(SettingsError);
});
it("rejects inactive-only imports, stale previews and overwriting active timers", () => {
  const preview = importBackup("[]");
  const cmd = {
    kind: "settings",
    action: "import",
    preview,
    expected: data,
  } as const;
  expect(configure(data, cmd)).toEqual(preview);
  expect(() => configure(active, { ...cmd, expected: active })).toThrow(
    SettingsError,
  );
  expect(() => configure(newStudyData(), cmd)).toThrow(SettingsError);
  expect(() =>
    configure(data, { ...cmd, preview: { ...preview, categories: [] } }),
  ).toThrow(SettingsError);
});
it("does not lock users out of legacy Pomodoro preferences", () => {
  const legacy = newStudyData();
  legacy.settings.pomodoroMinutes = 721;
  const cmd = {
    kind: "settings",
    action: "preferences",
    expected: legacy,
    values: { ...legacy.settings, timezone: "UTC" },
  } as const;
  expect(configure(legacy, cmd).settings.timezone).toBe("UTC");
  expect(() =>
    configure(legacy, {
      ...cmd,
      values: { ...cmd.values, pomodoroMinutes: 722 },
    }),
  ).toThrow(SettingsError);
});
