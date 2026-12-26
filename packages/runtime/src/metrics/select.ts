import type { RunMetrics } from "./types";

/** The n newest runs of each flow, in the order they were recorded. */
export function lastRuns(records: readonly RunMetrics[], n: number): RunMetrics[] {
  const kept = new Set([...byFlow(oldestFirst(records)).values()].flatMap((runs) => runs.slice(-n)));
  return records.filter((record) => kept.has(record));
}

/** The sort is stable: of two equal times, the later line stays the newer one. */
function oldestFirst(records: readonly RunMetrics[]): RunMetrics[] {
  return [...records].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
}

function byFlow(records: readonly RunMetrics[]): Map<string, RunMetrics[]> {
  const flows = new Map<string, RunMetrics[]>();
  for (const record of records) flows.set(record.flow, [...(flows.get(record.flow) ?? []), record]);
  return flows;
}
