// Replaying a run: its recorded events are enough to show the flow as it was at any moment.

import { idleRun, reduceRun, type RunEvent, type RunState } from "./run";

/** How the run looked after its first `count` events. */
export function stateAt(events: RunEvent[], count: number): RunState {
  return events.slice(0, Math.max(0, count)).reduce(reduceRun, idleRun());
}

/** Milliseconds into the run of the last of the first `count` events (0 before any). */
export function timeAt(events: RunEvent[], count: number): number {
  for (let i = Math.min(count, events.length) - 1; i >= 0; i--) {
    const t = events[i]!.t;
    if (t !== undefined) return t;
  }
  return 0;
}

/** The `count` that shows the first failure (a failed step, or a failed end of run), or `null` when nothing failed. */
export function firstFailure(events: RunEvent[]): number | null {
  const at = events.findIndex((e) => (e.type === "step:end" && !e.ok) || (e.type === "run:end" && !e.ok) || e.type === "run:stopped");
  return at < 0 ? null : at + 1;
}

const MIN_MS = 120;
const MAX_MS = 900;

/**
 * How long to wait before showing `events[index]` while playing: the real gap since the one before,
 * squeezed into a range so a long agent call does not freeze playback and a burst is still visible,
 * and divided by `speed`.
 */
export function replayDelay(events: RunEvent[], index: number, speed: number): number {
  if (index <= 0) return 0;
  const gap = (events[index]?.t ?? 0) - (events[index - 1]?.t ?? 0);
  return Math.min(MAX_MS, Math.max(MIN_MS, gap)) / speed;
}
