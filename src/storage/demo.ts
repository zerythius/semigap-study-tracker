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
  for (let day = 0; day < 180; day++) {
    // Vary older months without changing the example for the current week.
    if (day >= 30 && (day * 7) % 13 < [0, 5, 2, 8, 4, 7][Math.floor(day / 30)])
      continue;
    const minutes = [120, 60, 180, 60, 120, 60, 0, 120, 60][day % 9];
    if (!minutes) continue;
    const short = day >= 7 && day % 4 === 1;
    for (let slot = 0; slot < (short ? 1 : 2); slot++) {
      const [categoryId, ...topics] = subjects[(day + slot) % subjects.length];
      const suffix = String(day * 2 + slot + 1).padStart(12, "0");
      const date = shift(today, -day);
      // The sample profile uses Jakarta time throughout. Leave today's entries untimed.
      const hour = slot
        ? [16, 19, 19, 20, 15, 18, 21]
        : [6, 7, 8, 9, 7, 10, 12];
      const start = new Date(
        `${date}T${String(hour[day % 7]).padStart(2, "0")}:00:00+07:00`,
      );
      data.sessions.push({
        id: `00000000-0000-4000-8000-${suffix}`,
        date,
        startedAt: day ? start.toISOString() : undefined,
        categoryId,
        subject: topics[slot],
        durationSeconds:
          (short ? (day % 8 === 1 ? 20 : 45) : slot ? 60 : minutes) * 60,
        source: "manual",
        notes: "",
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
  }
  const samples = [
    ["utbk", "Penalaran matematika", "08:00", 60, "daily", 15],
    ["kuliah", "Kalkulus diferensial", "13:30", 90, "weekly", 30],
    ["mandarin", "Latihan kosakata HSK 1", "19:00", 45, "daily", 10],
  ] as const;
  data.schedules = samples.map(
    ([categoryId, subject, time, minutes, repeat, reminder], i) => ({
      id: `00000000-0000-4000-9000-00000000000${i}`,
      date: shift(today, -7),
      categoryId,
      subject,
      time,
      minutes,
      repeat,
      reminder,
      until: null,
    }),
  );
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
