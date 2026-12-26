import type { RunMetrics } from "./types";

/** The n newest runs of each flow, in the order they were recorded. */
export function lastRuns(records: readonly RunMetrics[], n: number): RunMetrics[] {
  const kept = new Set([...byFlow(oldestFirst(records)).values()].flatMap((runs) => runs.slice(-n)));
  return records.filter((record) => kept.has(record));
}

/** The sort is stable: of two equal times, the later line stays the newer one. */
function oldestFirst(records: readonly RunMetrics[]): RunMetrics[] {
  return [...records].sort((a, b) => instant(a) - instant(b));
}

/** An unreadable time counts as the oldest: NaN would leave the other runs out of order. */
function instant(record: RunMetrics): number {
  const time = Date.parse(record.time);
  return Number.isNaN(time) ? Number.MIN_SAFE_INTEGER : time;
}

function byFlow(records: readonly RunMetrics[]): Map<string, RunMetrics[]> {
  const flows = new Map<string, RunMetrics[]>();
  for (const record of records) {
    const runs = flows.get(record.flow);
    if (runs) runs.push(record);
    else flows.set(record.flow, [record]);
  }
  return flows;
}
