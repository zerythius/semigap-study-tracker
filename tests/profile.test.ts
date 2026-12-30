import { expect, test } from "vitest";
import { newStudyData } from "../src/domain/defaults";
import { studySchema } from "../src/domain/study";
import {
  initials,
  personalize,
  strength,
} from "../src/features/settings/profile";

test("older snapshots still load and onboarding preserves the original log", () => {
  const old = newStudyData();
  const data = personalize(old, "  Rani Putri  ", 14, "2027-04-24");
  expect(studySchema.parse(old)).toEqual(old);
  expect(studySchema.parse(data).settings).toMatchObject({
    displayName: "Rani Putri",
    defaultWeeklyTargetMinutes: 840,
    utbk2027Date: "2027-04-24",
  });
  expect(data.weeklyGoals[0].targetMinutes).toBe(840);
  expect(old.weeklyGoals).toHaveLength(0);
  expect(old.settings.displayName).toBeUndefined();
  expect(personalize(old, "Rani", 1).settings.utbk2027Date).toBeUndefined();
});
test("rejects invalid names, goals and exam dates before saving", () => {
  const data = newStudyData();
  for (const name of [" ", "x".repeat(41)])
    expect(() => personalize(data, name, 8)).toThrow();
  expect(() => personalize(data, "Rani", 169)).toThrow();
  expect(() => personalize(data, "Rani", 8, "2027-04-30")).toThrow();
});
test("initials use the first and last words", () => {
  expect(initials("  Rani Dwi Putri ")).toBe("RP");
  expect(initials("zeryth")).toBe("Z");
  expect(initials("")).toBe("");
});
test("password feedback highlights short, repeated and username-based entries", () => {
  for (const input of [
    "abc",
    "aaaaaaaaaaaaaaa",
    "rani123456789",
    "rani-bunga-pagi",
  ])
    expect(strength(input, "Rani")).toBe(1);
  expect(strength("telaga-jingga-senja", "rani")).toBe(3);
});
