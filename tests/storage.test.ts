import { describe, expect, it } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { exportBackup, importBackup } from "../src/storage/backup";
import {
  LocalStorageRepository,
  StorageConflict,
  storageKey,
} from "../src/storage/local-storage";

const row = {
  id: 1,
  date: "2024-02-29",
  category: " Utbk ",
  subject: "Aljabar",
  duration_minutes: 90,
  notes: "fungsi",
};

function memory(raw: string | null = null) {
  return {
    raw,
    getItem(key: string) {
      expect(key).toBe(storageKey);
      return this.raw;
    },
    setItem(key: string, value: string) {
      expect(key).toBe(storageKey);
      this.raw = value;
    },
  };
}

describe("backup", () => {
  it("normalizes CLI categories, keeps notes, converts minutes and round-trips v2", () => {
    const data = importBackup(
      JSON.stringify([
        row,
        { ...row, id: 2, category: "Fisika" },
        { ...row, id: 3, category: "FISIKA" },
      ]),
    );
    expect(data.categories).toHaveLength(6);
    expect(data.sessions[0]).toMatchObject({
      categoryId: "utbk",
      durationSeconds: 5400,
      notes: "fungsi",
      date: row.date,
      source: "import",
    });
    expect(data.sessions[1].categoryId).toBe(data.sessions[2].categoryId);
    expect(importBackup(exportBackup(data))).toEqual(data);
  });

  it.each([0, 721, 1.5, true, "30"])(
    "rejects invalid CLI minutes %s",
    (duration_minutes) => {
      expect(() =>
        importBackup(JSON.stringify([{ ...row, duration_minutes }])),
      ).toThrow();
    },
  );

  it.each([1, 720])("accepts CLI boundary %i", (duration_minutes) => {
    expect(
      importBackup(JSON.stringify([{ ...row, duration_minutes }])).sessions[0]
        .durationSeconds,
    ).toBe(duration_minutes * 60);
  });

  it("rejects an entire batch on bad dates, blank subjects or duplicate IDs", () => {
    for (const extra of [
      row,
      { ...row, id: 2, date: "2025-02-29" },
      { ...row, id: 2, subject: " " },
    ]) {
      expect(() => importBackup(JSON.stringify([row, extra]))).toThrow();
    }
  });

  it("rejects missing category references and invalid manual durations", () => {
    const data = importBackup(JSON.stringify([row]));
    const session = data.sessions[0];
    session.source = "manual";
    session.durationSeconds = 59;
    expect(() => exportBackup(data)).toThrow();
    session.source = "stopwatch";
    expect(() => exportBackup(data)).not.toThrow();
    session.categoryId = "missing";
    expect(() => exportBackup(data)).toThrow();
  });
});

describe("repository", () => {
  it("requires loading before saving and persists across instances", async () => {
    const store = memory();
    const repo = new LocalStorageRepository(store);
    const data = newStudyData();
    await expect(repo.save(data)).rejects.toThrow(StorageConflict);
    expect(await repo.load()).toBeNull();
    await repo.save(data);
    expect(await new LocalStorageRepository(store).load()).toEqual(data);
  });

  it.each(["{", "null", "[]", '{"schemaVersion":3}'])(
    "protects unreadable data %s",
    async (raw) => {
      const store = memory(raw);
      const repo = new LocalStorageRepository(store);
      await expect(repo.load()).rejects.toMatchObject({ raw });
      await expect(repo.save(newStudyData())).rejects.toThrow(StorageConflict);
      expect(store.raw).toBe(raw);
    },
  );

  it("refuses stale writes from another tab", async () => {
    const store = memory();
    const repo = new LocalStorageRepository(store);
    await repo.load();
    store.raw = exportBackup(newStudyData());
    await expect(repo.save(newStudyData())).rejects.toThrow(StorageConflict);
  });

  it("propagates quota failures and preserves the last good copy", async () => {
    const raw = exportBackup(newStudyData());
    const store = memory(raw);
    store.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const repo = new LocalStorageRepository(store);
    await repo.load();
    await expect(
      repo.save(importBackup(JSON.stringify([row]))),
    ).rejects.toThrow("QuotaExceededError");
    expect(store.raw).toBe(raw);
  });
});

it("rejects duplicate weekly targets and inconsistent running timers", () => {
  const data = newStudyData();
  const goal = {
    id: "one",
    weekStart: "2026-12-14",
    targetMinutes: 600,
    updatedAt: new Date().toISOString(),
  };
  data.weeklyGoals = [goal, { ...goal, id: "two" }];
  expect(() => exportBackup(data)).toThrow();
  data.weeklyGoals.pop();
  data.activeTimer = {
    id: crypto.randomUUID(),
    mode: "pomodoro",
    phase: "focus",
    status: "running",
    categoryId: "utbk",
    subject: "Math",
    accumulatedSeconds: 0,
    startedAt: null,
    plannedSeconds: 1500,
  };
  expect(() => exportBackup(data)).toThrow();
  data.activeTimer.startedAt = Date.now();
  expect(importBackup(exportBackup(data))).toEqual(data);
});

it("keeps the original revision while a second tab holds the write lock", async () => {
  const store = memory();
  const latest = newStudyData();
  latest.settings.pomodoroMinutes = 41;
  const repo = new LocalStorageRepository(store, {
    request: async (_key, write) => {
      store.raw = exportBackup(latest);
      await repo.load();
      write();
    },
  });
  await repo.load();
  await expect(repo.save(newStudyData())).rejects.toThrow(StorageConflict);
  expect(store.raw).toBe(exportBackup(latest));
});
