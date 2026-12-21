import { createMemo, createSignal } from "solid-js";
import { envNeeds } from "../domain/env";
import { cardAt } from "../domain/locate";
import type { Cell } from "../domain/carry";
import { createArrangeSession } from "./arrange";
import { createEditing } from "./editing";
import { layoutPlan } from "../domain/layout";
import type { LoadResult, SamHost } from "../host";

/** The flow the user is looking at: what is loaded, whether it is loading, and what went wrong. */
export function createFlowSession(host: SamHost, options: { autosave?: () => boolean; cell?: Cell } = {}) {
  const [result, setResult] = createSignal<LoadResult | null>(null);
  /** The newest result, readable at once (see where it is used). */
  let latest: LoadResult | null = null;
  const [busy, setBusy] = createSignal(false);
  /** Where the person put the cards, read before a flow is shown so it opens as they left it. */
  const arrange = createArrangeSession(host, options.cell);
  const [failure, setFailure] = createSignal<string | null>(null);
  /** The environment variables the flow on screen reads that are not set for the app. */
  const [unset, setUnset] = createSignal<string[]>([]);
  /** The text of the open file (empty if it could not be read): used to tell which card a line belongs to. */
  const [source, setSource] = createSignal("");

  const editing = createEditing(host, {
    path: () => result()?.path ?? null,
    flowName: () => (result()?.outcome.ok ? (result()!.outcome as { plan: { flow: string } }).plan.flow : undefined),
    source,
    setSource,
    // A change to the flow's shape keeps the cards where they are (see `arrange.carry`).
    setResult: (next) => {
      // `latest` and not `result()`: the signal only shows a new result after the batch, and two changes can land in one.
      const before = latest;
      const after = typeof next === "function" ? null : next;
      if (before && after && before.path === after.path && before.outcome.ok && after.outcome.ok) arrange.carry(before.outcome.plan, after.outcome.plan);
      latest = after;
      setResult(next);
    },
    autosave: options.autosave ?? (() => false),
  });

  /** Reading the file or the environment is only a courtesy: when it fails, there is no warning and no links from problems. */
  async function missing(path: string, loaded: LoadResult): Promise<string[]> {
    setSource("");
    editing.opened(null);
    if (!loaded.outcome.ok) return [];
    try {
      const text = await host.readFlow(path);
      setSource(text);
      editing.opened(text);
      const names = envNeeds(text, loaded.outcome.plan);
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
      if (loaded.path !== arrange.file()) await arrange.load(loaded.path);
      latest = loaded;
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
    // While editing, empty branches and bodies show a place to add a step.
    return current?.outcome.ok ? layoutPlan(current.outcome.plan, { slots: arrange.editing() }) : null;
    // The canvas is rebuilt whenever this changes; turning editing on or off must not rebuild it when nothing is drawn differently.
  }, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) });

  return {
    result,
    arrange,
    /** Changing the open file: edit, undo, redo, save. */
    editing,
    /** Whether the file on screen has changes not saved to disk. */
    unsaved: editing.unsaved,
    /** The text on screen (what is saved plus unsaved changes). */
    source,
    unset,
    /** The card (its id) a line of the open file belongs to, or `null`. */
    cardAtLine(line: number): string | null {
      const outcome = result()?.outcome;
      return outcome?.ok && source() ? cardAt(source(), outcome.plan, line) : null;
    },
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
      latest = null;
      setResult(null);
      arrange.forget();
      setUnset([]);
      setSource("");
      editing.opened(null);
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
