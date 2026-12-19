import type { StudyData, StudySettings, TimerState } from "../../domain/study";
import { localDay } from "../dashboard/statistics";

export type Setup = Pick<
  TimerState,
  "categoryId" | "subject" | "mode" | "phase"
>;
export type TimerAction = { kind: "timer"; now: number } & (
  | { action: "start"; setup: Setup }
  | {
      action: "pause" | "resume" | "finish" | "cancel" | "expire";
      expected: TimerState;
    }
);

export function planned(
  setup: Pick<Setup, "mode" | "phase">,
  settings: StudySettings,
) {
  if (setup.mode === "stopwatch") return null;
  const minutes = {
    focus: settings.pomodoroMinutes,
    "short-break": settings.shortBreakMinutes,
    "long-break": settings.longBreakMinutes,
  };
  return minutes[setup.phase] * 60;
}

export function elapsedMs(timer: TimerState, now: number) {
  const running =
    timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt);
  return timer.accumulatedSeconds * 1000 + (timer.remainderMs ?? 0) + running;
}
export function clock(seconds: number) {
  const h = Math.floor(seconds / 3600);
  return [...(h ? [h] : []), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function displaySeconds(timer: TimerState, now: number) {
  const elapsed = Math.floor(elapsedMs(timer, now) / 1000);
  return timer.plannedSeconds === null
    ? elapsed
    : Math.max(0, timer.plannedSeconds - elapsed);
}

export function due(timer: TimerState, now: number) {
  return (
    timer.plannedSeconds !== null &&
    elapsedMs(timer, now) >= timer.plannedSeconds * 1000
  );
}

export function transition(data: StudyData, cmd: TimerAction): StudyData {
  const t = data.activeTimer;
  const { now } = cmd;
  if (cmd.action === "start") {
    const setup = cmd.setup;
    if (
      t ||
      !setup.subject.trim() ||
      !data.categories.some(
        (c) => c.id === setup.categoryId && !c.isArchived,
      ) ||
      (setup.mode === "stopwatch" && setup.phase !== "focus")
    )
      throw new Error("Invalid timer setup");
    return {
      ...data,
      activeTimer: {
        ...setup,
        subject: setup.subject.trim(),
        id: crypto.randomUUID(),
        status: "running",
        firstStartedAt: now,
        startedAt: now,
        accumulatedSeconds: 0,
        plannedSeconds: planned(setup, data.settings),
      },
    };
  }
  // Only the snapshot that rendered a control may transition this timer.
  if (!t || cmd.expected !== t) throw new Error("Stale timer");
  const elapsed = elapsedMs(t, now);
  const expired = due(t, now);
  if (!expired) {
    switch (cmd.action) {
      case "cancel":
        return { ...data, activeTimer: null };
      case "pause":
        if (t.status !== "running") throw new Error("Not running");
        return {
          ...data,
          activeTimer: {
            ...t,
            status: "paused",
            pausedAt: now,
            startedAt: null,
            accumulatedSeconds: Math.floor(elapsed / 1000),
            remainderMs: elapsed % 1000,
          },
        };
      case "resume":
        if (t.status !== "paused") throw new Error("Not paused");
        return {
          ...data,
          activeTimer: {
            ...t,
            status: "running",
            startedAt: now,
            pausedAt: undefined,
          },
        };
      case "expire":
        throw new Error("Deadline not reached");
    }
  }
  const cleared = { ...data, activeTimer: null };
  if (t.phase !== "focus" || data.sessions.some((s) => s.id === t.id))
    return cleared;
  const durationSeconds = Math.min(
    Math.floor(elapsed / 1000),
    t.plannedSeconds ?? Infinity,
  );
  if (!durationSeconds) throw new Error("Empty session");
  // Late wake-ups belong to the original deadline, not the next page visit.
  const end =
    expired && t.startedAt !== null
      ? now - (elapsed - durationSeconds * 1000)
      : t.status === "paused"
        ? (t.pausedAt ?? now)
        : now;
  const endedAt = new Date(end).toISOString();
  const savedAt = new Date(now).toISOString();
  return {
    ...cleared,
    sessions: [
      ...data.sessions,
      {
        id: t.id,
        subject: t.subject,
        categoryId: t.categoryId,
        source: t.mode,
        notes: "",
        durationSeconds,
        date: localDay(new Date(end), data.settings.timezone),
        startedAt:
          t.firstStartedAt === undefined
            ? undefined
            : new Date(t.firstStartedAt).toISOString(),
        endedAt,
        createdAt: savedAt,
        updatedAt: savedAt,
      },
    ],
  };
}
