import { passwordLimits } from "../../domain/cloud";
import type { StudyData } from "../../domain/study";
import { configure, weekOf } from "./model";

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])]
    .map((w) => Array.from(w)[0])
    .join("")
    .toLocaleUpperCase("id-ID");
}

// A local hint only. The shared credentials schema defines acceptance.
export function strength(value: string, user: string) {
  const lower = value.toLowerCase();
  if (
    value.length < passwordLimits.minLength ||
    new Set(lower).size < 5 ||
    /password|qwerty|123456|semigap|katasandi/.test(lower) ||
    (user.trim().length >= 3 && lower.includes(user.trim().toLowerCase()))
  )
    return 1;
  if (value.length >= 15 && new Set(lower).size >= 8) return 3;
  return 2;
}

export function personalize(
  data: StudyData,
  name: string,
  hours: number,
  date?: string,
  now = new Date(),
) {
  const named = configure(
    data,
    { kind: "settings", action: "name", name, expected: data },
    now,
  );
  const dated = configure(
    named,
    { kind: "settings", action: "exam", date, expected: named },
    now,
  );
  return configure(
    dated,
    {
      kind: "settings",
      action: "goal",
      minutes: hours * 60,
      repeat: true,
      week: weekOf(dated, now),
      expected: dated,
    },
    now,
  );
}
