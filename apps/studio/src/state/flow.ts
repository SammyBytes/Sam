import { createMemo, createSignal } from "solid-js";
import { layoutPlan } from "../domain/layout";
import type { LoadResult, SamHost } from "../host";

/** The flow the user is looking at: what is loaded, whether it is loading, and what went wrong. */
export function createFlowSession(host: SamHost) {
  const [result, setResult] = createSignal<LoadResult | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [failure, setFailure] = createSignal<string | null>(null);

  async function load(path: string, flow?: string): Promise<void> {
    setBusy(true);
    setFailure(null);
    try {
      setResult(await host.loadFlow(path, flow));
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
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
    /** Loads a file the person already chose (for example, by dropping it on the window). */
    openPath: (path: string) => load(path),
    /** Plans another flow of the file already open. */
    pickFlow(flow: string): Promise<void> {
      const current = result();
      return current ? load(current.path, flow) : Promise.resolve();
    },
  };
}

export type FlowSession = ReturnType<typeof createFlowSession>;
