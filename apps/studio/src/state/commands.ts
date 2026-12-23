import type { Command } from "../domain/commands";
import { toggleDirection, direction } from "./orientation";
import { LAYOUTS, setMenuLayout, toggleSidebar } from "./settings";
import { toggleTheme } from "./theme";
import type { FlowSession } from "./flow";
import type { RunSession } from "./run";
import type { Workspace } from "./workspace";

/** What the commands need from the window: the sessions, and the few things only the window can do. */
export type CommandDeps = {
  flow: FlowSession;
  workspace: Workspace;
  run: RunSession;
  newProject: () => void;
  preferences: () => void;
  /** Opens the Guide panel. */
  guide: () => void;
  /** Plays the guided tour. */
  tour: () => void;
  problems: () => void;
  /** Whether `sam check` found anything, so "Show problems" is only offered when it would show something. */
  hasProblems: () => boolean;
  goToNode: (id: string) => void;
};

/**
 * Every command the app has, as of now: the list changes with what is open (a run in progress,
 * the cards of the flow). Ask again whenever you need to show or run one.
 */
export function createCommands(d: CommandDeps): () => Command[] {
  return () => {
    const hasFlow = d.flow.result() !== null;
    const hasPlan = d.flow.graph() !== null;
    const idle = !d.run.running();
    const workspace = d.workspace;
    const nodes = (d.flow.graph()?.nodes ?? []).filter((n) => n.id !== "start");
    const base: Command[] = [
      { id: "open", title: "Open flow…", group: "Flow", keys: "mod+o", enabled: () => idle, run: () => void d.flow.open() },
      { id: "new-project", title: "New project…", group: "Flow", enabled: () => idle, run: d.newProject },
      { id: "close-tab", title: "Close tab", group: "Flow", keys: "mod+w", enabled: () => workspace.active() !== null, run: () => void workspace.closeActive() },
      { id: "next-tab", title: "Next tab", group: "Flow", keys: "ctrl+tab", enabled: () => workspace.tabs().length > 1, run: () => workspace.step(1) },
      { id: "previous-tab", title: "Previous tab", group: "Flow", keys: "ctrl+shift+tab", enabled: () => workspace.tabs().length > 1, run: () => workspace.step(-1) },
      ...tabCommands(workspace),
      { id: "home", title: "Go to start screen", group: "Flow", enabled: () => hasFlow && idle, run: () => d.flow.close() },
      { id: "run", title: "Run the flow", group: "Run", enabled: () => hasPlan && idle, run: () => void d.run.start(d.run.input(), false) },
      { id: "stop", title: "Stop the run", group: "Run", keys: "escape", enabled: () => !idle, run: () => void d.run.cancel() },
      { id: "dry-run", title: "Dry run the flow", group: "Run", enabled: () => hasPlan && idle, run: () => void d.run.start(d.run.input(), true) },
      { id: "arrange", title: d.flow.arrange.editing() ? "Stop editing the flow" : "Edit the flow", group: "View", enabled: () => hasPlan, run: () => { d.flow.arrange.toggleEditing(); if (d.flow.arrange.editing()) void d.flow.editing.ensureAst(); } },
      { id: "save", title: "Save", group: "Flow", keys: "mod+s", enabled: () => d.flow.unsaved(), run: () => void d.flow.editing.save() },
      { id: "undo", title: "Undo the last change", group: "Flow", keys: "mod+z", enabled: () => d.flow.editing.canUndo(), run: () => void d.flow.editing.undo() },
      { id: "redo", title: "Redo", group: "Flow", keys: "mod+shift+z", enabled: () => d.flow.editing.canRedo(), run: () => void d.flow.editing.redo() },
      { id: "problems", title: "Show problems", group: "View", enabled: d.hasProblems, run: d.problems },
      { id: "direction", title: direction() === "down" ? "Read the flow left to right" : "Read the flow top to bottom", group: "View", enabled: () => true, run: toggleDirection },
      { id: "sidebar", title: "Show or hide the menu", group: "View", keys: "mod+b", enabled: () => true, run: toggleSidebar },
      ...LAYOUTS.map((layout, i): Command => ({ id: `menu-${layout}`, title: `Menu layout: ${{ sidebar: "sidebar", rail: "rail and panel", switcher: "top switcher" }[layout]}`, group: "View", keys: `mod+shift+${i + 1}`, enabled: () => true, run: () => setMenuLayout(layout) })),
      { id: "theme", title: "Switch light and dark theme", group: "View", enabled: () => true, run: toggleTheme },
      { id: "guide", title: "Open the Guide", group: "App", enabled: () => true, run: d.guide },
      { id: "tour", title: "Take the one-minute tour", group: "App", enabled: () => idle, run: d.tour },
      { id: "preferences", title: "Preferences…", group: "App", enabled: () => true, run: d.preferences },
    ];
    const go: Command[] = nodes.map((n) => ({
      id: `go:${n.id}`,
      title: `Go to ${n.title}${n.detail ? ` · ${n.detail}` : ""}`,
      group: "Nodes",
      enabled: () => true,
      run: () => d.goToNode(n.id),
    }));
    return [...base, ...go];
  };
}

const basename = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/** "Go to tab" for each open tab; Ctrl/Cmd+1 to 9 and 0 are the first ten. */
function tabCommands(workspace: Workspace): Command[] {
  return workspace.tabs().map((tab, index) => ({
    id: `tab-${tab.id}`,
    title: `Go to tab: ${basename(tab.flow.result()?.path ?? "") || "Flow"}`,
    group: "Flow",
    keys: index < 9 ? `mod+${index + 1}` : index === 9 ? "mod+0" : undefined,
    enabled: () => workspace.active() !== tab,
    run: () => workspace.select(tab),
  }));
}
