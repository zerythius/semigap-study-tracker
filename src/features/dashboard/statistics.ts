import type { StudyData } from "../../domain/study";

export function localDay(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// Shift a calendar date without applying a second time-zone conversion.
export function shift(day: string, n: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

export function weekStart(today: string, firstDay: 0 | 1) {
  return shift(today, -((new Date(today).getUTCDay() - firstDay + 7) % 7));
}

export function summarize(data: StudyData, today: string, range: 7 | 30) {
  const start = weekStart(today, data.settings.weekStartsOn);
  const first = shift(today, 1 - range);
  const daily = new Map<string, { seconds: number; sessions: number }>();
  const totals = new Map<string, number>();
  let week = 0,
    month = 0,
    count = 0;
  for (const { date, durationSeconds: seconds, categoryId } of data.sessions) {
    if (date > today) continue;
    const row = daily.get(date) ?? { seconds: 0, sessions: 0 };
    row.seconds += seconds;
    row.sessions++;
    daily.set(date, row);
    if (date >= start) {
      week += seconds;
      count++;
    }
    if (date.slice(0, 7) === today.slice(0, 7)) month += seconds;
    if (date >= first)
      totals.set(categoryId, (totals.get(categoryId) ?? 0) + seconds);
  }
  const qualifies = (day: string) => (daily.get(day)?.seconds ?? 0) >= 60;
  let streak = 0;
  for (
    let day = qualifies(today) ? today : shift(today, -1);
    qualifies(day);
    day = shift(day, -1)
  )
    streak++;
  const target =
    (data.weeklyGoals.find((goal) => goal.weekStart === start)?.targetMinutes ??
      data.settings.defaultWeeklyTargetMinutes) * 60;
  const days = Array.from({ length: range }, (_, i) => {
    const date = shift(first, i);
    return { date, ...(daily.get(date) ?? { seconds: 0, sessions: 0 }) };
  });
  const categories = data.categories
    .map(({ id, name, color }) => ({
      id,
      name,
      fill: color,
      seconds: totals.get(id) ?? 0,
    }))
    .filter((c) => c.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);
  return {
    daily,
    start,
    week,
    month,
    count,
    streak,
    target,
    days,
    categories,
    total: categories.reduce((sum, c) => sum + c.seconds, 0),
  };
}

export type Summary = ReturnType<typeof summarize>;

export function duration(seconds: number, compact = false) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (seconds < 60) return seconds ? seconds + " dtk" : "0 jam";
  if (compact)
    return [hours && hours + "j", minutes && minutes + "m"]
      .filter(Boolean)
      .join(" ");
  return [hours && hours + " jam", minutes && minutes + " mnt"]
    .filter(Boolean)
    .join(" ");
}
