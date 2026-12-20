import { utbk2027, type StudyData } from "../../domain/study";
import { shift, weekStart, type Summary } from "./statistics";

export function countdown(today: string, personal?: string) {
  const target = personal ?? utbk2027.start;
  // Both inputs are plain calendar days. Daylight saving never changes the count.
  const days = Math.max(0, (Date.parse(target) - Date.parse(today)) / 86400000);
  const label = days
    ? `${days} hari lagi`
    : today === target
      ? "Hari ini"
      : !personal && today <= utbk2027.end
        ? "Sedang berlangsung"
        : "Telah selesai";
  return { target, days, label };
}

export function analyze(
  data: StudyData,
  today: string,
  daily: Summary["daily"],
) {
  const { timezone, weekStartsOn } = data.settings;
  const start = shift(weekStart(today, weekStartsOn), -11 * 7);
  const days = Array.from({ length: 12 * 7 }, (_, index) => {
    const date = shift(start, index);
    const row = daily.get(date) ?? { seconds: 0, sessions: 0 };
    const level = [0, 1800, 3600, 7200].filter((limit) =>
      limit === 0 ? row.seconds > 0 : row.seconds >= limit,
    ).length;
    return { date, ...row, level };
  });
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today.slice(0, 7) + "-01");
    date.setUTCMonth(date.getUTCMonth() + index - 5);
    return { date: date.toISOString().slice(0, 10), seconds: 0, sessions: 0 };
  });
  const byMonth = new Map(months.map((row) => [row.date.slice(0, 7), row]));
  for (const [date, row] of daily) {
    const month = byMonth.get(date.slice(0, 7));
    if (month) {
      month.sessions += row.sessions;
      month.seconds += row.seconds;
    }
  }
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    seconds: 0,
    sessions: 0,
  }));
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    hourCycle: "h23",
  });
  const first = shift(today, -29);
  let missing = 0;
  for (const session of data.sessions) {
    if (session.date > today || session.date < first) continue;
    // A record's creation time may be days later than the actual study session.
    if (!session.startedAt) {
      missing++;
      continue;
    }
    const row = hours[Number(clock.format(new Date(session.startedAt)))];
    row.seconds += session.durationSeconds;
    row.sessions++;
  }
  return { days, months, hours, missing };
}
