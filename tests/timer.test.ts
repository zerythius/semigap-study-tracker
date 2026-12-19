import { expect, it } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { studySchema, type StudyData } from "../src/domain/study";
import {
  clock,
  displaySeconds,
  elapsedMs,
  transition,
  type TimerAction,
  type Setup,
} from "../src/features/timer/model";
import { summarize } from "../src/features/dashboard/statistics";

const start = Date.parse("2026-12-18T16:30:00Z");
function begin(setup: Partial<Setup> = {}) {
  return transition(newStudyData(), {
    kind: "timer",
    action: "start",
    now: start,
    setup: {
      categoryId: "utbk",
      subject: "Logika",
      phase: "focus",
      mode: "pomodoro",
      ...setup,
    },
  });
}
function step(
  data: StudyData,
  action: Exclude<TimerAction["action"], "start">,
  ms: number,
) {
  return transition(data, {
    kind: "timer",
    action,
    now: start + ms,
    expected: data.activeTimer!,
  });
}
it("restores a paused stopwatch and preserves fractions across resumes", () => {
  const paused = step(begin({ mode: "stopwatch" }), "pause", 1950);
  const restored = studySchema.parse(JSON.parse(JSON.stringify(paused)));
  expect(elapsedMs(restored.activeTimer!, start + 100000)).toBe(1950);
  const resumed = step(restored, "resume", 100000);
  const final = step(resumed, "finish", 100050);
  expect(final.sessions[0]).toMatchObject({
    durationSeconds: 2,
    source: "stopwatch",
    startedAt: new Date(start).toISOString(),
  });
  expect(final.activeTimer).toBeNull();
});
it("saves a late Pomodoro on its deadline day even after midnight", () => {
  const data = begin();
  const result = step(data, "expire", 7200000);
  expect(result.sessions[0]).toMatchObject({
    date: "2026-12-18",
    durationSeconds: 1500,
    source: "pomodoro",
    id: data.activeTimer!.id,
    endedAt: "2026-12-18T16:55:00.000Z",
  });
  expect(summarize(result, "2026-12-18", 7)).toMatchObject({
    count: 1,
    week: 1500,
    streak: 1,
  });
  expect(studySchema.parse(result).activeTimer).toBeNull();
});
it("does not expire early or count paused time", () => {
  const pause = step(begin(), "pause", 90000);
  const resume = step(pause, "resume", 150000);
  expect(displaySeconds(resume.activeTimer!, start + 1559999)).toBe(1);
  expect(() => step(resume, "expire", 1559999)).toThrow();
  expect(step(resume, "expire", 1560000).sessions[0].durationSeconds).toBe(
    1500,
  );
});
it.each(["short-break", "long-break"] as const)(
  "excludes %s from the log",
  (phase) => {
    const d = begin({ phase });
    expect(d.activeTimer!.plannedSeconds).toBe(
      phase === "short-break" ? 300 : 900,
    );
    expect(step(d, "expire", 900000)).toEqual(newStudyData());
  },
);
it("distinguishes early finish from cancellation", () => {
  const d = begin();
  expect(step(d, "cancel", 60000)).toEqual(newStudyData());
  expect(step(d, "finish", 60999).sessions[0].durationSeconds).toBe(60);
  expect(() => step(d, "finish", 1)).toThrow();
});
it("rejects stale actions and prevents duplicate sessions", () => {
  const d = begin();
  const result = step(d, "finish", 10000);
  expect(() =>
    transition(result, {
      kind: "timer",
      action: "finish",
      expected: d.activeTimer!,
      now: start + 12000,
    }),
  ).toThrow();
  expect(
    step({ ...result, activeTimer: d.activeTimer }, "finish", 10000).sessions,
  ).toHaveLength(1);
  expect(() =>
    transition(begin(), {
      kind: "timer",
      action: "cancel",
      expected: d.activeTimer!,
      now: start + 10000,
    }),
  ).toThrow();
});
it("formats long stopwatch runs and clamps countdowns", () => {
  expect(clock(3601)).toBe("01:00:01");
  expect(clock(0)).toBe("00:00");
  expect(displaySeconds(begin().activeTimer!, start + 7200000)).toBe(0);
});
it("saves instead of losing a focus period when a late pause races expiry", () => {
  expect(step(begin(), "pause", 1500500).sessions[0].durationSeconds).toBe(
    1500,
  );
});

it("credits the last active day when a paused timer is saved after midnight", () => {
  const paused = step(begin({ mode: "stopwatch" }), "pause", 61000);
  const restored = studySchema.parse(JSON.parse(JSON.stringify(paused)));
  const result = step(restored, "finish", 3600000);
  expect(result.sessions[0]).toMatchObject({
    date: "2026-12-18",
    durationSeconds: 61,
    endedAt: new Date(start + 61000).toISOString(),
  });
});
it("rejects a backup that reuses a logged session ID for a timer", () => {
  const running = begin();
  const done = step(running, "finish", 61000);
  expect(
    studySchema.safeParse({ ...done, activeTimer: running.activeTimer })
      .success,
  ).toBe(false);
});
