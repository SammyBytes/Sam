import { expect, test } from "bun:test";
import { untilNext } from "./schedule";

const at = (hours: number, minutes = 0) => new Date(2026, 0, 10, hours, minutes);

test("waits until later today, or until tomorrow once the time has passed", () => {
  expect(untilNext("07:00", at(6))).toBe(3_600_000);
  expect(untilNext("07:00", at(7))).toBe(24 * 3_600_000);
});

test("refuses a time that is not HH:MM", () => {
  expect(() => untilNext("7am", at(6))).toThrow("HH:MM");
});
