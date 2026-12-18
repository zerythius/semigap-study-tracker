import { z } from "zod";
import { newStudyData } from "../domain/defaults";
import {
  categoryKey, label, manualMinutes, studyDate, studySchema, unique, type StudyData,
} from "../domain/study";

const cliRows = z.array(z.strictObject({
  id: z.int().positive(), date: studyDate, category: label, subject: label,
  duration_minutes: manualMinutes, notes: z.string().default(""),
})).refine(rows => unique(rows.map(row => row.id)), "Duplicate CLI session ID");

function migrateCli(input: unknown): StudyData {
  const data = newStudyData();
  const categories = new Map(data.categories.map(c => [categoryKey(c.name), c]));
  const now = new Date().toISOString();
  for (const row of cliRows.parse(input)) {
    const key = categoryKey(row.category);
    let category = categories.get(key);
    if (!category) {
      category = {
        id: key, name: row.category, color: "#A1A1AA", icon: "folder", isArchived: false,
      };
      categories.set(key, category);
      data.categories.push(category);
    }
    data.sessions.push({
      id: crypto.randomUUID(), date: row.date, subject: row.subject,
      categoryId: category.id, durationSeconds: row.duration_minutes * 60,
      source: "import", notes: row.notes, createdAt: now, updatedAt: now,
    });
  }
  return studySchema.parse(data);
}

// Return a replacement preview. Only the caller can commit it to a repository.
export function importBackup(raw: string): StudyData {
  const input: unknown = JSON.parse(raw);
  return Array.isArray(input) ? migrateCli(input) : studySchema.parse(input);
}

export function exportBackup(data: StudyData): string {
  return JSON.stringify(studySchema.parse(data));
}
