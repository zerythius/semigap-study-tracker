import { z } from "zod";

export const label = z.string().trim().min(1);
export const studyDate = z.iso.date().refine(date => !date.startsWith("0000"));
export const manualMinutes = z.int().min(1).max(720);
const positive = z.int().positive();
const timestamp = z.iso.datetime({ offset: true });

const category = z.strictObject({
  id: label, name: label, color: z.string().regex(/^#[0-9a-f]{6}$/i),
  icon: label, isArchived: z.boolean(),
});

const session = z.strictObject({
  id: z.uuid(), date: studyDate, categoryId: label, subject: label,
  durationSeconds: positive, notes: z.string(),
  source: z.enum(["manual", "import", "pomodoro", "stopwatch"]),
  startedAt: timestamp.optional(), endedAt: timestamp.optional(),
  createdAt: timestamp, updatedAt: timestamp,
}).refine(s => !["manual", "import"].includes(s.source)
  || manualMinutes.safeParse(s.durationSeconds / 60).success, "Invalid manual duration")
  .refine(s => !s.startedAt || !s.endedAt || Date.parse(s.startedAt) <= Date.parse(s.endedAt),
    "Session ends before it starts");

const goal = z.strictObject({
  id: label, weekStart: studyDate, targetMinutes: positive, updatedAt: timestamp,
});

const timer = z.strictObject({
  pausedAt: z.int().nonnegative().optional(),
  firstStartedAt: z.int().nonnegative().optional(),
  remainderMs: z.int().min(0).max(999).optional(),
  id: z.uuid(), categoryId: label, subject: label,
  mode: z.enum(["pomodoro", "stopwatch"]),
  phase: z.enum(["focus", "short-break", "long-break"]),
  status: z.enum(["idle", "running", "paused", "completed"]),
  startedAt: z.int().nonnegative().nullable(),
  accumulatedSeconds: z.int().nonnegative(), plannedSeconds: positive.nullable(),
}).refine(t => (t.status === "running") === (t.startedAt !== null), "Invalid timer start")
  .refine(t => t.mode === "pomodoro" ? t.plannedSeconds !== null
    : t.plannedSeconds === null && t.phase === "focus", "Invalid timer mode");

// https://snpmb.id/jadwal-penting — keep prior years readable in backups.
export const utbk2027 = { start: "2027-04-20", end: "2027-04-29" };
export const examDate = studyDate.refine(date => date >= utbk2027.start && date <= utbk2027.end);

export const avatarColor = z.enum(["Hijau", "Biru", "Ungu", "Jingga"]);
export const displayName = label.max(40);
const settings = z.strictObject({
  displayName: displayName.optional(),
  avatarColor: avatarColor.optional(),
  utbk2027Date: examDate.optional(),
  theme: z.enum(["dark", "light", "system"]),
  timezone: label.refine(timeZone => {
    try {
      new Intl.DateTimeFormat("id", { timeZone });
      return true;
    } catch { return false; }
  }),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  defaultWeeklyTargetMinutes: positive, pomodoroMinutes: positive,
  shortBreakMinutes: positive, longBreakMinutes: positive, soundEnabled: z.boolean(),
});

export const categoryKey = (name: string) => name.trim().toLowerCase();

export function unique(values: readonly (string | number)[]) {
  return new Set(values).size === values.length;
}

export const scheduleSchema = z.strictObject({
  id: z.uuid(), subject: label.max(100), categoryId: label,
  date: studyDate, time: z.iso.time({ precision: -1 }),
  minutes: manualMinutes,
  repeat: z.enum(["once", "daily", "weekly", "monthly", "yearly"]),
  until: studyDate.nullable(),
  reminder: z.union([z.literal(0), z.literal(5), z.literal(10), z.literal(15),
    z.literal(30), z.literal(60), z.literal(1440)]).nullable(),
}).refine(s => !s.until || (s.repeat !== "once" && s.until >= s.date),
  "Invalid recurrence end");
export type Schedule = z.infer<typeof scheduleSchema>;

export const studySchema = z.strictObject({
  schemaVersion: z.literal(2), schedules: z.array(scheduleSchema).default([]),
  categories: z.array(category), sessions: z.array(session),
  weeklyGoals: z.array(goal), settings, activeTimer: timer.nullable(),
}).refine(d => [d.categories, d.sessions, d.schedules, d.weeklyGoals].every(rows =>
  unique(rows.map(row => row.id))) && unique(d.weeklyGoals.map(g => g.weekStart))
  && unique(d.categories.map(c => categoryKey(c.name))), "Duplicate ID, category or week")
  .refine(d=>!d.activeTimer||!d.sessions.some(s=>s.id===d.activeTimer?.id),"Timer ID already recorded")
  .refine(d => {
    const ids = new Set(d.categories.map(c => c.id));
    return d.schedules.every(s => ids.has(s.categoryId))
      && d.sessions.every(s => ids.has(s.categoryId))
      && (!d.activeTimer || ids.has(d.activeTimer.categoryId));
  }, "Unknown category");

export type StudyData = z.infer<typeof studySchema>;
export type StudySession = z.infer<typeof session>;
export type Category = z.infer<typeof category>;
export type WeeklyGoal = z.infer<typeof goal>;
export type TimerState = z.infer<typeof timer>;
export type StudySettings = z.infer<typeof settings>;
