import { expect, it } from "vitest";
import { DemoRepository } from "../src/storage/demo";
import { studySchema } from "../src/domain/study";
import { summarize } from "../src/features/dashboard/statistics";

const now = new Date("2025-12-31T17:15:00Z");

it("seeds valid rolling sessions on Jakarta dates across New Year", async () => {
  const data = await new DemoRepository(now).load();
  expect(studySchema.safeParse(data).success).toBe(true);
  expect(data.sessions[0].date).toBe("2026-01-01");
  expect(data.sessions.some(s => s.date === "2025-12-03")).toBe(true);
  expect(data.sessions.at(-1)!.date < "2025-08-01").toBe(true);
  const week = summarize(data, "2026-01-01", 7);
  expect(week.streak).toBe(6);
  expect(week.categories).toHaveLength(4);
  expect(summarize(data, "2026-01-01", 30).total).toBeGreaterThan(week.total);
});

it("keeps changes inside one instance and rejects invalid writes", async () => {
  const demo = new DemoRepository(now);
  const initial = await demo.load();
  await demo.save({ ...initial, sessions: [] });
  await expect(demo.save({ ...initial, categories: [] })).rejects.toThrow();
  expect((await demo.load()).sessions).toHaveLength(0);
  expect((await new DemoRepository(now).load()).sessions).toHaveLength(initial.sessions.length);
});
