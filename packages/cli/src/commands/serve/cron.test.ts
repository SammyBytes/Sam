import { describe, expect, test } from "bun:test";
import { parseCron } from "./cron";

const at = (iso: string, cron: string, zone = "UTC") => parseCron(cron, zone).matches(new Date(iso));

describe("cron", () => {
  test("reads the time in the schedule's zone", () => {
    expect(at("2026-12-25T11:00:00Z", "0 7 * * *", "America/Santo_Domingo")).toBe(true);
    expect(at("2026-12-25T07:00:00Z", "0 7 * * *", "America/Santo_Domingo")).toBe(false);
    expect(at("2026-12-25T00:00:00Z", "0 0 * * *")).toBe(true);
  });

  test("supports lists, ranges and steps", () => {
    expect(at("2026-12-25T09:30:00Z", "*/15 8-10 * * *")).toBe(true);
    expect(at("2026-12-25T09:31:00Z", "0,30 9 * * *")).toBe(false);
    expect(at("2026-12-25T09:45:00Z", "5/20 9 * * *")).toBe(true);
  });

  test("matches day or weekday when both are set, as cron does", () => {
    // 2026-12-25 is a Friday
    expect(at("2026-12-25T00:00:00Z", "0 0 1 * 5")).toBe(true);
    expect(at("2026-12-25T00:00:00Z", "0 0 25 * 1")).toBe(true);
    expect(at("2026-12-27T00:00:00Z", "0 0 * * 7")).toBe(true);
    expect(at("2026-12-25T00:00:00Z", "0 0 * * 1")).toBe(false);
  });

  test.each(["* * *", "60 * * * *", "* 24 * * *", "a * * * *", "5-1 * * * *", "*/0 * * * *"])("refuses %p", (expression) => {
    expect(() => parseCron(expression, "UTC")).toThrow();
  });

  test("refuses an unknown time zone", () => {
    expect(() => parseCron("* * * * *", "Mars/Olympus")).toThrow();
  });
});
