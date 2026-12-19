import { newStudyData } from "../domain/defaults";
import { studySchema, type StudyData } from "../domain/study";
import { localDay, shift } from "../features/dashboard/statistics";
import type { StudyRepository } from "./repository";

const subjects = [
  ["utbk", "Penalaran matematika", "Literasi bahasa Indonesia"],
  ["kuliah", "Kalkulus", "Sistem operasi"],
  ["mandarin", "Kosakata HSK 1", "Latihan nada"],
  ["programming", "TypeScript", "Komponen React"],
];

function sampleData(now: Date) {
  const data = newStudyData();
  const today = localDay(now, data.settings.timezone);
  const timestamp = now.toISOString();
  data.settings.soundEnabled = false;
  // Rolling dates keep the demo useful across week, month and year boundaries.
  for (let day = 0; day < 30; day++) {
    const minutes = [120, 60, 180, 60, 120, 60, 0, 120, 60][day % 9];
    if (!minutes) continue;
    for (let slot = 0; slot < 2; slot++) {
      const [categoryId, ...topics] = subjects[(day + slot) % subjects.length];
      const suffix = String(day * 2 + slot + 1).padStart(12, "0");
      data.sessions.push({
        id: `00000000-0000-4000-8000-${suffix}`,
        date: shift(today, -day),
        categoryId,
        subject: topics[slot],
        durationSeconds: (slot ? 60 : minutes) * 60,
        source: "manual",
        notes: "",
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
  }
  return studySchema.parse(data);
}

export class DemoRepository implements StudyRepository {
  private data: StudyData;

  constructor(now = new Date()) {
    this.data = sampleData(now);
  }

  async load() {
    return this.data;
  }

  async save(data: StudyData) {
    this.data = studySchema.parse(data);
  }
}
