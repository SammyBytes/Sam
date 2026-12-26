import { describe, expect, test } from "bun:test";
import { lastRuns } from "./select";
import type { RunMetrics } from "./types";

function record(flow: string, run: string, day: number): RunMetrics {
  const time = `2026-01-0${day}T00:00:00.000Z`;
  return { v: 1, time, run, sam: "1.0.0", flow, file: "a.sb", source: "aaa", ok: true, duration_ms: 1, steps: [] };
}

const ids = (records: readonly RunMetrics[]) => records.map((item) => item.run);

describe("lastRuns", () => {
  test("keeps exactly the n newest runs of each flow", () => {
    const records = [record("A", "a1", 1), record("B", "b1", 2), record("A", "a2", 3), record("B", "b2", 4), record("A", "a3", 5), record("B", "b3", 6)];
    expect(ids(lastRuns(records, 2))).toEqual(["a2", "b2", "a3", "b3"]);
  });

  test("keeps all the runs of a flow with fewer than n", () => {
    const records = [record("A", "a1", 1), record("B", "b1", 2), record("A", "a2", 3), record("A", "a3", 4)];
    expect(ids(lastRuns(records, 2))).toEqual(["b1", "a2", "a3"]);
  });

  test("follows time, not line order, and leaves the input as it was", () => {
    const records = [record("A", "newest", 3), record("A", "oldest", 1), record("A", "middle", 2)];
    expect(ids(lastRuns(records, 2))).toEqual(["newest", "middle"]);
    expect(ids(records)).toEqual(["newest", "oldest", "middle"]);
  });

  test("takes the later line when times are equal", () => {
    const records = [record("A", "first", 1), record("A", "second", 1)];
    expect(ids(lastRuns(records, 1))).toEqual(["second"]);
  });

  test("counts a run with no steps, without pulling in an older one", () => {
    const older = record("A", "older", 1);
    older.steps = [{ kind: "check", name: "Ok", ok: true, duration_ms: 1, retries: 0, verify_retries: 0, usage: null }];
    expect(ids(lastRuns([older, record("A", "empty", 2)], 1))).toEqual(["empty"]);
  });

  test("an unreadable time does not push out a newer run for an older one", () => {
    const damaged = { ...record("A", "damaged", 1), time: "garbage" };
    const records = [record("A", "middle", 2), damaged, record("A", "newest", 3), record("A", "oldest", 1)];
    expect(ids(lastRuns(records, 2))).not.toContain("oldest");
  });

  test("compares instants, not the text of the time", () => {
    const later = { ...record("A", "later", 1), time: "2026-01-01T23:00:00.000-05:00" };
    expect(ids(lastRuns([later, record("A", "earlier", 2)], 1))).toEqual(["later"]);
  });
});
