import type { Summary } from "./statistics";

export function greeting(now: Date, timeZone: string, name?: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  const period =
    hour < 4 || hour >= 18
      ? "malam"
      : hour < 11
        ? "pagi"
        : hour < 15
          ? "siang"
          : "sore";
  const first = name?.trim().split(/\s+/)[0];
  return "Selamat " + period + (first ? ", " + first : "");
}

// Freeze today's share at the start of the day, then credit each logged second.
export function dailyPlan(
  today: string,
  stats: Pick<Summary, "start" | "week" | "daily" | "target" | "streak">,
) {
  const { start, week, daily, target, streak } = stats;
  const logged = daily.get(today)?.seconds ?? 0;
  const daysLeft = 7 - (Date.parse(today) - Date.parse(start)) / 86400000;
  const share = (target - (week - logged)) / daysLeft;
  const remaining = Math.max(0, Math.ceil((share - logged) / 60));
  const message =
    logged >= 60
      ? streak === 1
        ? "Hari pertama tercatat. Sampai jumpa besok!"
        : "Sudah " + streak + " hari berturut-turut. Pertahankan ritmemu!"
      : streak
        ? "Belajar satu menit lagi untuk menjaga streak " + streak + " hari."
        : "Mulai streak baru dengan satu menit belajar.";
  return { remaining, message };
}
