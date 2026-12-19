import { Download } from "lucide-react";
import type { Schedule } from "@/domain/study";
import { calendarFile } from "./ics";

export default function DownloadLink({
  schedule,
  zone,
}: {
  schedule: Schedule;
  zone: string;
}) {
  return (
    <a
      download="semigap.ics"
      href={
        "data:text/calendar;charset=utf-8," +
        encodeURIComponent(calendarFile(schedule, zone))
      }
    >
      <Download size={17} /> Unduh kalender (.ics)
    </a>
  );
}
