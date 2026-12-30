import { z } from "zod";
import {
  avatarColor,
  categoryKey,
  displayName,
  examDate,
  studySchema,
  type StudyData,
  type Category,
  type StudySettings,
} from "../../domain/study";
import { localDay, weekStart } from "../dashboard/statistics";

export type Preferences = Pick<
  StudySettings,
  | "weekStartsOn"
  | "timezone"
  | "pomodoroMinutes"
  | "shortBreakMinutes"
  | "longBreakMinutes"
  | "soundEnabled"
>;
export type SettingsAction = { kind: "settings"; expected: StudyData } & (
  | { action: "name"; name: string; color?: string }
  | { action: "exam"; date?: string }
  | { action: "goal"; minutes: number; repeat: boolean; week: string }
  | { action: "preferences"; values: Preferences }
  | { action: "category"; category: Category }
  | { action: "import"; preview: StudyData }
);
export class SettingsError extends Error {}
export function weekOf(data: StudyData, now: Date) {
  const { timezone, weekStartsOn } = data.settings;
  return weekStart(localDay(now, timezone), weekStartsOn);
}
// Keep longer legacy intervals editable without blocking unrelated changes.
export function timerMinutes(previous: number) {
  return z.int().min(1).max(Math.max(720, previous));
}
export function requireActiveCategory(categories: Category[]) {
  if (!categories.some((c) => !c.isArchived))
    throw new SettingsError("Sisakan minimal satu kategori aktif.");
}
export function configure(
  data: StudyData,
  cmd: SettingsAction,
  now = new Date(),
): StudyData {
  const { expected } = cmd;
  const conflict = () => {
    throw new SettingsError(
      "Data berubah. Periksa data terbaru dan coba lagi.",
    );
  };
  if (cmd.action === "import") {
    if (expected !== data) conflict();
    if (data.activeTimer)
      throw new SettingsError(
        "Selesaikan atau batalkan timer sebelum mengimpor.",
      );
    requireActiveCategory(cmd.preview.categories);
    return studySchema.parse(cmd.preview);
  }
  if (cmd.action === "category") {
    const item = { ...cmd.category, name: cmd.category.name.trim() };
    if (data.categories !== expected.categories) conflict();
    if (
      !item.name ||
      data.categories.some(
        (c) =>
          c.id !== item.id && categoryKey(c.name) === categoryKey(item.name),
      )
    )
      throw new SettingsError("Nama kategori wajib diisi dan harus unik.");
    if (item.isArchived && item.id === data.activeTimer?.categoryId)
      throw new SettingsError("Kategori ini sedang dipakai timer.");
    const categories = data.categories.some((c) => c.id === item.id)
      ? data.categories.map((c) => (c.id === item.id ? item : c))
      : [...data.categories, item];
    requireActiveCategory(categories);
    return { ...data, categories };
  }
  if (expected.settings !== data.settings) conflict();
  if (cmd.action === "name") {
    const name = displayName.safeParse(cmd.name);
    if (!name.success)
      throw new SettingsError("Isi nama panggilan dengan 1–40 karakter.");
    const settings = { ...data.settings, displayName: name.data };
    if (cmd.color !== undefined) {
      const color = avatarColor.safeParse(cmd.color);
      if (!color.success) throw new SettingsError("Pilih warna avatar.");
      settings.avatarColor = color.data;
    }
    return { ...data, settings };
  }
  if (cmd.action === "exam") {
    const result = examDate.optional().safeParse(cmd.date);
    if (!result.success)
      throw new SettingsError("Pilih tanggal dalam periode UTBK 2027.");
    const settings = { ...data.settings };
    if (result.data) settings.utbk2027Date = result.data;
    else delete settings.utbk2027Date;
    return { ...data, settings };
  }
  if (cmd.action === "preferences") {
    const v = cmd.values;
    if (
      !(
        ["pomodoroMinutes", "shortBreakMinutes", "longBreakMinutes"] as const
      ).every(
        (key) => timerMinutes(data.settings[key]).safeParse(v[key]).success,
      )
    )
      throw new SettingsError("Durasi harus 1–720 menit.");
    return { ...data, settings: { ...data.settings, ...v } };
  }
  if (
    cmd.week !== weekOf(data, now) ||
    expected.weeklyGoals !== data.weeklyGoals
  )
    conflict();
  if (
    !z
      .int()
      .min(1)
      .max(7 * 24 * 60)
      .safeParse(cmd.minutes).success
  )
    throw new SettingsError("Target harus antara 1 menit dan 168 jam.");
  const previous = data.weeklyGoals.find((g) => g.weekStart === cmd.week);
  const goal = {
    id: previous?.id ?? crypto.randomUUID(),
    weekStart: cmd.week,
    targetMinutes: cmd.minutes,
    updatedAt: now.toISOString(),
  };
  return {
    ...data,
    weeklyGoals: [...data.weeklyGoals.filter((g) => g !== previous), goal],
    settings: cmd.repeat
      ? { ...data.settings, defaultWeeklyTargetMinutes: cmd.minutes }
      : data.settings,
  };
}
