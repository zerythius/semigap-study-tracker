import { categoryKey, type StudyData } from "./study";

export function newStudyData(): StudyData {
  return {
    schemaVersion: 2, sessions: [], schedules: [], weeklyGoals: [], activeTimer: null,
    categories: [
      ["UTBK", "#A3E635", "graduation-cap"],
      ["Kuliah", "#60A5FA", "book"],
      ["Mandarin", "#FB923C", "languages"],
      ["Programming", "#A78BFA", "code"],
      ["Other", "#A1A1AA", "folder"],
    ].map(([name, color, icon]) => ({
      id: categoryKey(name), name, color, icon, isArchived: false,
    })),
    settings: {
      theme: "dark", timezone: "Asia/Jakarta", weekStartsOn: 1,
      defaultWeeklyTargetMinutes: 1800, pomodoroMinutes: 25,
      shortBreakMinutes: 5, longBreakMinutes: 15, soundEnabled: true,
    },
  };
}
