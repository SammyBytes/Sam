import { createSignal } from "solid-js";
import { cancelRun, idleRun, parseRunEvent, reduceRun, type RunState } from "../domain/run";
import type { RunHandle, SamHost } from "../host";
import type { FlowSession } from "./flow";

/** Running the flow on screen: starts and stops a run and keeps what it did so far. */
export function createRunSession(host: SamHost, flow: FlowSession) {
  const [state, setState] = createSignal<RunState>(idleRun());
  const [failure, setFailure] = createSignal<string | null>(null);
  // What the next run will be given: kept here so the toolbar and the command palette share them.
  const [input, setInput] = createSignal("");
  const [dryRun, setDryRun] = createSignal(false);
  let handle: RunHandle | null = null;
  /** Identifies the run whose events count; a run that was cancelled or replaced stops being heard. */
  let active: object | null = null;

  const running = () => state().status === "running";

  return {
    state,
    /** The text given to the flow, and whether the next run is a dry run (no agent is called). */
    input,
    setInput,
    dryRun,
    toggleDryRun: () => setDryRun(!dryRun()),
    /** Why the last run could not start (sam's message), if it could not. */
    failure,
    running,
    /** Runs the flow on screen. Does nothing without a flow or while a run is in progress. */
    async start(input: string, dryRun: boolean): Promise<void> {
      const loaded = flow.result();
      if (!loaded?.outcome.ok || running()) return;
      setFailure(null);
      setState({ ...idleRun(), status: "running", dryRun });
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
          setState((s) => reduceRun(s, event));
        },
      );
      try {
        await handle.finished;
        // The stream ended without a run:end (the process died): do not leave the run looking alive.
        if (active === token && !ended) setState((s) => cancelRun(s));
      } catch (error) {
        if (active === token) {
          setFailure(error instanceof Error ? error.message : String(error));
          setState(idleRun());
        }
      }
    },
    /** Stops the run in progress. */
    async cancel(): Promise<void> {
      if (!handle || !running()) return;
      const stopping = handle;
      active = null;
      setState((s) => cancelRun(s));
      await stopping.cancel();
    },
    /** Hides the message of a run that could not start. */
    dismissFailure(): void {
      setFailure(null);
    },
    /** Forgets the last run and shows the flow at rest again. */
    clear(): void {
      if (!running()) setState(idleRun());
    },
  };
}

export type RunSession = ReturnType<typeof createRunSession>;
