import {
  scheduleSchema,
  type Schedule,
  type StudyData,
} from "../../domain/study";

export type ScheduleAction = {
  kind: "schedule";
  expected: StudyData;
  original?: Schedule;
  value: Schedule | null;
};

export function changeSchedule(
  data: StudyData,
  { expected, original, value }: ScheduleAction,
): StudyData {
  const id = original?.id ?? value?.id;
  if (
    !id ||
    data.schedules !== expected.schedules ||
    data.settings.timezone !== expected.settings.timezone ||
    data.schedules.find((s) => s.id === id) !== original ||
    (value &&
      (value.id !== id ||
        !data.categories.some(
          (c) =>
            c.id === value.categoryId &&
            (!c.isArchived || original?.categoryId === c.id),
        )))
  ) {
    throw new Error("Schedule conflict");
  }
  const schedules = data.schedules.filter((s) => s.id !== id);
  if (value) schedules.push(scheduleSchema.parse(value));
  return { ...data, schedules };
}
