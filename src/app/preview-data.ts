export const categories = [
  ["UTBK", 9, "var(--color-accent)"],
  ["Kuliah", 6, "var(--color-sky)"],
  ["Mandarin", 4, "var(--color-lilac)"],
  ["Lainnya", 2, "var(--color-apricot)"],
] as const;

export const hoursTotal = categories.reduce((sum, [, hours]) => sum + hours, 0);
export const target = 30;
