import { createRoot, createSignal } from "solid-js";
import { withTransition } from "./transition";
import type { Cell } from "../domain/carry";
import type { SamHost } from "../host";
import { createFlowSession, type FlowSession } from "./flow";
import { createRunSession, type RunSession } from "./run";

/** One open flow: what is on screen for it and the run it may have. */
export type Tab = { id: number; flow: FlowSession; run: RunSession; dispose: () => void };

/** Reads every property from whatever `pick` returns now, except the ones in `own`. */
function through<T extends object>(pick: () => T, own: Partial<T> = {}): T {
  return new Proxy({} as T, {
    get: (_, key) => (key in own ? (own as Record<PropertyKey, unknown>)[key] : (pick() as Record<PropertyKey, unknown>)[key]),
  });
}

/**
 * Several flows open at once. Each has its own session and run, so its cards, selection, arrangement and
 * run result stay as the person left them. `flow` and `run` always mean the flow being looked at, so the
 * rest of the app does not need to know there are tabs; only opening and closing are different.
 * The start screen is not a tab: going home keeps the tabs.
 */
export function createWorkspace(host: SamHost, options: { maxRuns?: () => number; autosave?: () => boolean; cell?: Cell } = {}) {
  const maxRuns = options.maxRuns ?? (() => 3);
  const autosave = options.autosave ?? (() => false);
  let count = 0;
  /** Why a run may not start now: as many are already in progress as the preference allows. */
  const blockedStart = (): string | null => {
    const going = tabs().filter((t) => t.run.running()).length;
    return going >= maxRuns()
      ? `${going} ${going === 1 ? "run is" : "runs are"} already in progress, which is the most Preferences allows. Wait for one to finish or stop one.`
      : null;
  };
  const make = (): Tab =>
    createRoot((dispose) => {
      const flow = createFlowSession(host, { autosave, cell: options.cell });
      return { id: ++count, flow, run: createRunSession(host, flow, blockedStart), dispose };
    });
  const home = make();
  const [tabs, setTabs] = createSignal<Tab[]>([]);
  const [current, setCurrent] = createSignal<Tab>(home);

  // The tab being looked at, known at once: on screen it changes with the transition, and a quick second key press
  // (Ctrl+Tab twice) must start from where the first one went, not from where the screen still is.
  let shown: Tab = home;
  const select = (tab: Tab) => {
    if (tab === shown) return;
    shown = tab;
    withTransition(() => setCurrent(tab));
  };

  /** Opens a file in its own tab, or shows its tab when it is already open. `false` when it could not be read. */
  async function openPath(path: string): Promise<boolean> {
    const existing = tabs().find((t) => t.flow.result()?.path === path);
    if (existing) {
      select(existing);
      return true;
    }
    const tab = make();
    const opened = await tab.flow.openPath(path);
    // A tab that failed stays, showing why; the person closes it.
    setTabs([...tabs(), tab]);
    select(tab);
    return opened;
  }

  async function closeTab(tab: Tab): Promise<void> {
    if (tab.run.running()) await tab.run.cancel();
    const all = tabs();
    const at = all.indexOf(tab);
    if (at < 0) return;
    const rest = all.filter((t) => t !== tab);
    setTabs(rest);
    if (shown === tab) select(rest[Math.min(at, rest.length - 1)] ?? home);
    tab.dispose();
  }

  const flow = through<FlowSession>(() => current().flow, {
    open: async () => {
      const path = await host.openFlow().catch(() => null);
      if (path) await openPath(path);
    },
    openPath,
    close: () => select(home),
  });
  const run = through<RunSession>(() => current().run);

  return {
    flow,
    run,
    tabs,
    /** The tab being looked at, or `null` on the start screen. */
    active: (): Tab | null => (current() === home ? null : current()),
    select,
    closeTab,
    /** Closes the tab being looked at (nothing on the start screen). */
    closeActive: async (): Promise<void> => {
      if (shown !== home) await closeTab(shown);
    },
    /** Moves to the next (`1`) or previous (`-1`) tab, round the ends. */
    step(by: 1 | -1): void {
      const all = tabs();
      if (all.length < 2) return;
      const at = all.indexOf(shown);
      select(all[(at + by + all.length) % all.length] ?? all[0]!);
    },
  };
}

export type Workspace = ReturnType<typeof createWorkspace>;
