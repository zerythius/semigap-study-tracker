import { expect, it } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { summarize } from "../src/features/dashboard/statistics";
import {
  applyChange,
  emptyFilters,
  fields,
  filterSessions,
  makeSession,
  SessionConflict,
} from "../src/features/sessions/model";

const input = {
  subject: "  Logika ",
  categoryId: "utbk",
  date: "2026-12-18",
  duration: "90",
  notes: " Tes Silogisme ",
};
const session = makeSession(fields().parse(input));
const data = applyChange(newStudyData(), { kind: "add", session });

it("trims, converts minutes and updates the dashboard after an edit", () => {
  expect(session).toMatchObject({
    subject: "Logika",
    notes: "Tes Silogisme",
    durationSeconds: 5400,
  });
  const edit = makeSession(fields().parse({ ...input, duration: 30 }), session);
  const next = applyChange(data, {
    kind: "edit",
    session: edit,
    original: session,
  });
  expect(edit.id).toBe(session.id);
  expect(edit.createdAt).toBe(session.createdAt);
  expect(summarize(next, input.date, 7).week).toBe(1800);
  expect(data.sessions[0].durationSeconds).toBe(5400);
});

it("rejects invalid form data", () => {
  for (const patch of [
    { subject: " " },
    { date: "2026-02-29" },
    { categoryId: "" },
    { duration: "1.5" },
    { duration: "0" },
    { duration: "721" },
  ])
    expect(fields().safeParse({ ...input, ...patch }).success).toBe(false);
});
it("combines case-insensitive search with category and calendar date", () => {
  const other = { ...session, categoryId: "kuliah", date: "2026-12-17" };
  expect(
    filterSessions([other, session], {
      categoryId: "utbk",
      date: session.date,
      query: " SILOGISME ",
    }),
  ).toEqual([session]);
  expect(
    filterSessions([other, session], { ...emptyFilters, query: "logika" }),
  ).toEqual([session, other]);
  expect(
    filterSessions([other, session], {
      ...emptyFilters,
      date: other.date,
      categoryId: "utbk",
    }),
  ).toEqual([]);
});
it("restores the exact deleted session without dropping intervening additions", () => {
  const removed = applyChange(data, { kind: "delete", session });
  const other = makeSession(fields().parse(input));
  const interim = applyChange(removed, { kind: "add", session: other });
  const restored = applyChange(interim, { kind: "restore", session });
  expect(restored.sessions).toEqual([other, session]);
  expect(() => applyChange(restored, { kind: "restore", session })).toThrow(
    SessionConflict,
  );
});
it("rejects stale edits and stale deletes, including removed optional fields", () => {
  const original = { ...session, startedAt: session.createdAt };
  expect(() => applyChange(data, { kind: "edit", session, original })).toThrow(
    SessionConflict,
  );
  expect(() =>
    applyChange(data, { kind: "delete", session: original }),
  ).toThrow(SessionConflict);
});
it("keeps timer precision and provenance on a notes-only edit", () => {
  const timer = {
    ...session,
    source: "stopwatch" as const,
    durationSeconds: 90,
  };
  const next = makeSession(
    fields(timer).parse({ ...input, notes: "Baru" }),
    timer,
  );
  expect(next).toMatchObject({
    ...timer,
    notes: "Baru",
    updatedAt: next.updatedAt,
  });
});
it("allows editing an archived session but blocks new entries in that category", () => {
  const archived = newStudyData();
  archived.categories[0].isArchived = true;
  expect(() => applyChange(archived, { kind: "add", session })).toThrow(
    SessionConflict,
  );
  const restored = applyChange(archived, { kind: "restore", session });
  expect(
    applyChange(restored, { kind: "edit", session, original: session })
      .sessions,
  ).toEqual([session]);
});
