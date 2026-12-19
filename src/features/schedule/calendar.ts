import { Temporal } from "@js-temporal/polyfill";
import type { Schedule } from "../../domain/study";
import { localDay, shift } from "../dashboard/statistics";

export const frequencies = {
  once: "Sekali",
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
  yearly: "Tahunan",
};
export const offsets = [0, 5, 10, 15, 30, 60, 1440] as const;
export function reminderText(value: Schedule["reminder"]) {
  if (value === null) return "Tanpa pengingat";
  if (!value) return "Saat mulai";
  return (
    (value === 1440 ? "1 hari" : value === 60 ? "1 jam" : value + " menit") +
    " sebelumnya"
  );
}

// Match the original date rather than adding months repeatedly (Jan 31 skips February).
export function occurs(s: Schedule, day: string) {
  if (day < s.date || (s.until && day > s.until)) return false;
  switch (s.repeat) {
    case "once":
      return day === s.date;
    case "daily":
      return true;
    case "weekly":
      return new Date(day).getUTCDay() === new Date(s.date).getUTCDay();
    case "monthly":
      return day.slice(8) === s.date.slice(8);
    case "yearly":
      return day.slice(5) === s.date.slice(5);
  }
}
export function startAt(s: Schedule, zone: string, day = s.date) {
  const wall = Temporal.PlainDateTime.from(day + "T" + s.time);
  const start = wall.toZonedDateTime(zone);
  // Skip nonexistent local times during daylight-saving transitions.
  return start.toPlainDateTime().equals(wall) ? start : null;
}

export function occurrence(s: Schedule, zone: string, date: string) {
  return occurs(s, date) ? startAt(s, zone, date) : null;
}

export function due(s: Schedule, zone: string, now: Date) {
  const alerts = [];
  if (s.reminder === null) return [];
  const today = localDay(now, zone);
  for (const date of [today, shift(today, 1), shift(today, 2)]) {
    const start = occurrence(s, zone, date);
    if (!start) continue;
    const remaining = start.epochMilliseconds - now.getTime();
    if (remaining <= s.reminder * 60000 && remaining > -60000)
      alerts.push({
        id: s.id + date + s.time + s.reminder,
        subject: s.subject,
        date,
        time: s.time,
      });
  }
  return alerts;
}

export function compact(stamp: string) {
  return stamp.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}
export function rule(s: Schedule, zone: string) {
  if (s.repeat === "once") return "";
  const until = s.until
    ? Temporal.PlainDate.from(s.until)
        .add({ days: 1 })
        .toZonedDateTime(zone)
        .subtract({ seconds: 1 })
        .toInstant()
    : null;
  return (
    "RRULE:FREQ=" +
    s.repeat.toUpperCase() +
    (until ? ";UNTIL=" + compact(until.toString()) : "")
  );
}
export function googleUrl(s: Schedule, zone: string) {
  const start = startAt(s, zone);
  if (!start) return null;
  const end = start.add({ minutes: s.minutes });
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: s.subject,
    dates: [start, end].map((t) => compact(t.toInstant().toString())).join("/"),
    stz: zone,
    etz: zone,
    ctz: zone,
  });
  const recurrence = rule(s, zone);
  if (recurrence) q.set("recur", recurrence);
  return "https://calendar.google.com/calendar/r/eventedit?" + q;
}
