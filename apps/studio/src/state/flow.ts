import { createMemo, createSignal } from "solid-js";
import { envNeeds } from "../domain/env";
import { layoutPlan } from "../domain/layout";
import type { LoadResult, SamHost } from "../host";

/** The flow the user is looking at: what is loaded, whether it is loading, and what went wrong. */
export function createFlowSession(host: SamHost) {
  const [result, setResult] = createSignal<LoadResult | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [failure, setFailure] = createSignal<string | null>(null);
  /** The environment variables the flow on screen reads that are not set for the app. */
  const [unset, setUnset] = createSignal<string[]>([]);

  /** Reading the file or the environment is only a courtesy: when it fails, there is simply no warning. */
  async function missing(path: string, loaded: LoadResult): Promise<string[]> {
    if (!loaded.outcome.ok) return [];
    try {
      const names = envNeeds(await host.readFlow(path), loaded.outcome.plan);
      return names.length ? await host.unsetEnv(names) : [];
    } catch {
      return [];
    }
  }

  /** Loads a flow. `false` when the host failed (for example the file is gone). */
  async function load(path: string, flow?: string): Promise<boolean> {
    setBusy(true);
    setFailure(null);
    try {
      const loaded = await host.loadFlow(path, flow);
      setResult(loaded);
      setUnset(await missing(path, loaded));
      return true;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const graph = createMemo(() => {
    const current = result();
    return current?.outcome.ok ? layoutPlan(current.outcome.plan) : null;
  });

  return {
    result,
    unset,
    busy,
    failure,
    graph,
    /** Asks for a file and loads it. Does nothing when the user cancels. */
    async open(): Promise<void> {
      const path = await host.openFlow().catch((error: unknown) => {
        setFailure(String(error));
        return null;
      });
      if (path) await load(path);
    },
    /** Leaves the flow on screen and goes back to the start screen. */
    close(): void {
      setResult(null);
      setUnset([]);
      setFailure(null);
    },
    /** Loads a file the person already chose (for example, by dropping it on the window). */
    openPath: (path: string) => load(path),
    /** Plans another flow of the file already open. */
    async pickFlow(flow: string): Promise<void> {
      const current = result();
      if (current) await load(current.path, flow);
    },
  };
}

export type FlowSession = ReturnType<typeof createFlowSession>;
