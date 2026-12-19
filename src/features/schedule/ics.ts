import { tzlib_get_ical_block } from "timezones-ical-library";
import type { Schedule } from "../../domain/study";
import { compact, rule, startAt } from "./calendar";

function fold(line: string) {
  let result = "",
    size = 0;
  const encoder = new TextEncoder();
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      result += "\r\n ";
      size = 1;
    }
    result += char;
    size += bytes;
  }
  return result;
}
export function calendarFile(s: Schedule, zone: string, now = new Date()) {
  const start = startAt(s, zone);
  if (!start) throw new Error("Nonexistent start time");
  const block = tzlib_get_ical_block(start.timeZoneId);
  const [definition, tzid] = Array.isArray(block) ? block : [];
  const title = s.subject
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");
  const alarm =
    s.reminder === null
      ? []
      : [
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "DESCRIPTION:" + title,
          "TRIGGER:" + (s.reminder ? "-" : "") + "PT" + s.reminder + "M",
          "END:VALARM",
        ];
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Semigap//Study Tracker//ID",
      ...(definition?.split(/\r?\n/) ?? []),
      "BEGIN:VEVENT",
      "UID:" + s.id + "@semigap-study-tracker.vercel.app",
      "DTSTAMP:" + compact(now.toISOString()),
      "SUMMARY:" + title,
      "DTSTART;" +
        (tzid || "TZID=" + start.timeZoneId) +
        ":" +
        compact(start.toPlainDateTime().toString()),
      "DURATION:PT" + s.minutes + "M",
      rule(s, zone),
      ...alarm,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
