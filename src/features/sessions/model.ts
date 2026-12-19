import { z } from "zod";
import {
  label,
  manualMinutes,
  studyDate,
  type StudySession,
  type StudyData,
} from "../../domain/study";

export function usesSeconds(session?: StudySession) {
  return session?.source === "stopwatch" || session?.source === "pomodoro";
}
export const fields = (original?: StudySession) =>
  z.object({
    subject: label,
    categoryId: label,
    date: studyDate,
    notes: z.string().trim(),
    duration: z.coerce
      .number()
      .pipe(usesSeconds(original) ? z.int().positive() : manualMinutes),
  });
export type Change =
  | { kind: "add" | "restore"; session: StudySession }
  | { kind: "edit"; session: StudySession; original: StudySession }
  | { kind: "delete"; session: StudySession };

export function makeSession(
  values: z.output<ReturnType<typeof fields>>,
  original?: StudySession,
): StudySession {
  const { duration, ...input } = values;
  const now = new Date().toISOString();
  return {
    ...(original ?? {
      id: crypto.randomUUID(),
      createdAt: now,
      source: "manual" as const,
    }),
    ...input,
    durationSeconds: usesSeconds(original) ? duration : duration * 60,
    updatedAt: now,
  };
}

export class SessionConflict extends Error {}
export function applyChange(data: StudyData, change: Change): StudyData {
  const { session, kind } = change;
  const existing = data.sessions.find((s) => s.id === session.id);
  if (kind === "edit" || kind === "delete") {
    const original = kind === "edit" ? change.original : session;
    if (
      !existing ||
      (
        Object.keys({ ...original, ...existing }) as (keyof StudySession)[]
      ).some((key) => existing[key] !== original[key])
    )
      throw new SessionConflict();
  } else if (existing) throw new SessionConflict();
  if (
    kind !== "delete" &&
    !data.categories.some(
      (c) =>
        c.id === session.categoryId &&
        (!c.isArchived || kind === "restore" || existing?.categoryId === c.id),
    )
  )
    throw new SessionConflict();
  const sessions =
    kind === "delete"
      ? data.sessions.filter((s) => s !== existing)
      : kind === "edit"
        ? data.sessions.map((s) => (s === existing ? session : s))
        : [...data.sessions, session];
  return { ...data, sessions };
}

export const emptyFilters = { query: "", date: "", categoryId: "" };
export function filterSessions(
  rows: StudySession[],
  filters: typeof emptyFilters,
) {
  const { query, date, categoryId } = filters;
  const needle = query.trim().toLowerCase();
  return rows
    .filter(
      (s) =>
        (!date || date === s.date) &&
        (!categoryId || s.categoryId === categoryId) &&
        [s.subject, s.notes].some((text) =>
          text.toLowerCase().includes(needle),
        ),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
}
