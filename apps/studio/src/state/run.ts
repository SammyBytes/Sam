import { createMemo, createSignal, onCleanup } from "solid-js";
import { firstFailure, replayDelay, stateAt, timeAt } from "../domain/replay";
import { explainStartFailure, idleRun, parseRunEvent, reduceRun, type RunEvent, type RunState } from "../domain/run";
import type { RunHandle, SamHost } from "../host";
import type { FlowSession } from "./flow";

/** A run is recorded event by event so it can be replayed; past this many events the end is not kept. */
const MAX_EVENTS = 20000;
const SPEEDS = [1, 2, 4];

/** Running the flow on screen: starts and stops a run, keeps what it did, and replays it. */
export function createRunSession(host: SamHost, flow: FlowSession) {
  const [live, setLive] = createSignal<RunState>(idleRun());
  const [events, setEvents] = createSignal<RunEvent[]>([]);
  /** How many events are shown. `null` follows the run as it happens. */
  const [position, setPosition] = createSignal<number | null>(null);
  const [playing, setPlaying] = createSignal(false);
  const [speed, setSpeed] = createSignal(1);
  const [failure, setFailure] = createSignal<string | null>(null);
  // What the next run will be given: kept here so the toolbar and the command palette share them.
  const [input, setInput] = createSignal("");
  const [dryRun, setDryRun] = createSignal(false);
  let handle: RunHandle | null = null;
  /** Identifies the run whose events count; a run that was cancelled or replaced stops being heard. */
  let active: object | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** What the cards show: the run as it happens, or as it was at the position the person chose. */
  const state = createMemo(() => (position() === null ? live() : stateAt(events(), position()!)));
  const running = () => live().status === "running";
  const total = () => events().length;
  const count = () => position() ?? total();

  let began = 0;
  /** Keeps the event with its time: sam's own, or (stopped, demo) when it was heard. */
  const record = (heard: RunEvent) => {
    const event = { ...heard, t: heard.t ?? Date.now() - began };
    setLive((s) => reduceRun(s, event));
    setEvents((all) => (all.length < MAX_EVENTS ? [...all, event] : all));
  };

  const stopPlaying = () => {
    clearTimeout(timer);
    setPlaying(false);
  };
  onCleanup(() => clearTimeout(timer));

  /** Shows the run as it was after `n` events. Following the end of a finished or running run is "live". */
  const scrubTo = (n: number) => {
    stopPlaying();
    setPosition(n >= total() ? null : Math.max(0, n));
  };

  return {
    /** The run as shown now (live, or the replayed moment). */
    state,
    /** The text given to the flow, and whether the next run is a dry run (no agent is called). */
    input,
    setInput,
    dryRun,
    toggleDryRun: () => setDryRun(!dryRun()),
    /** Why the last run could not start (sam's message), if it could not. */
    failure,
    /** A run is in progress (whatever moment is being shown). */
    running,
    /** Runs the flow on screen. Does nothing without a flow or while a run is in progress. */
    async start(input: string, dryRun: boolean): Promise<void> {
      const loaded = flow.result();
      if (!loaded?.outcome.ok || running()) return;
      stopPlaying();
      setFailure(null);
      setEvents([]);
      setPosition(null);
      began = Date.now();
      setLive({ ...idleRun(), status: "running", dryRun });
      // Writes are batched, so what happened is tracked here and not read back from the state.
      const token = {};
      active = token;
      let ended = false;
      handle = host.runFlow(
        { path: loaded.path, flow: loaded.outcome.plan.flow, args: input.trim() ? [input] : [], dryRun },
        (line) => {
          const event = parseRunEvent(line);
          if (!event || active !== token) return;
          ended = ended || event.type === "run:end";
          record(event);
        },
      );
      try {
        await handle.finished;
        // The stream ended without a run:end (the process died): do not leave the run looking alive.
        if (active === token && !ended) record({ type: "run:stopped" });
      } catch (error) {
        if (active === token) {
          setFailure(explainStartFailure(error instanceof Error ? error.message : String(error)));
          setLive(idleRun());
          setEvents([]);
        }
      }
    },
    /** Stops the run in progress. */
    async cancel(): Promise<void> {
      if (!handle || !running()) return;
      const stopping = handle;
      active = null;
      record({ type: "run:stopped" });
      await stopping.cancel();
    },
    /** Hides the message of a run that could not start. */
    dismissFailure(): void {
      setFailure(null);
    },
    /** Forgets the last run and shows the flow at rest again. */
    clear(): void {
      if (running()) return;
      stopPlaying();
      setLive(idleRun());
      setEvents([]);
      setPosition(null);
    },

    // Replay
    /** How many events there are, how many are shown, and the time into the run of the last one shown. */
    total,
    count,
    time: () => timeAt(events(), count()),
    /** Whether the cards follow the run as it happens (not looking at an earlier moment). */
    isLive: () => position() === null,
    playing,
    speed,
    /** The position that shows the first failure, or `null` when nothing failed. */
    failureAt: () => firstFailure(events()),
    scrubTo,
    goLive(): void {
      stopPlaying();
      setPosition(null);
    },
    jumpToFailure(): void {
      const at = firstFailure(events());
      if (at !== null) scrubTo(at);
    },
    cycleSpeed(): void {
      setSpeed(SPEEDS[(SPEEDS.indexOf(speed()) + 1) % SPEEDS.length]!);
    },
    /** Plays the recorded run from the shown moment (from the start when it was at the end). Pauses if already playing. */
    togglePlay(): void {
      if (playing()) return stopPlaying();
      if (!total()) return;
      let cursor = position() === null || position()! >= total() ? 0 : position()!;
      setPosition(cursor);
      setPlaying(true);
      const schedule = () => {
        timer = setTimeout(() => {
          cursor += 1;
          if (cursor >= total()) {
            stopPlaying();
            setPosition(null);
          } else {
            setPosition(cursor);
            schedule();
          }
        }, replayDelay(events(), cursor, speed()));
      };
      schedule();
    },
  };
}

export type RunSession = ReturnType<typeof createRunSession>;
