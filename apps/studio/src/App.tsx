import { createEffect, createSignal, onCleanup, onSettled } from "solid-js";
import { matchesShortcut } from "./domain/commands";
import { CommandPalette } from "./features/palette/CommandPalette";
import { createCommands } from "./state/commands";
import { commandUses, recordCommandUse } from "./state/usage";
import { availableExamples } from "./domain/examples";
import { NewProjectDialog } from "./features/project/NewProjectDialog";
import { Sidebar } from "./features/sidebar/Sidebar";
import { createProjectCreator } from "./state/project";
import { PreferencesPanel } from "./features/preferences/PreferencesPanel";
import { GuidePanel } from "./features/guide/GuidePanel";
import { LibraryPanel } from "./features/library/LibraryPanel";
import { tourSeen } from "./state/guide";
import { forgetProject, pinProject, recents, rememberProject } from "./state/recents";
import { forgetFile, autosave, lastFile, maxRuns, menuLayout, rememberFile, startup } from "./state/settings";
import "./app.css";
import { DiagnosticsPanel } from "./features/diagnostics/DiagnosticsPanel";
import { DropOverlay } from "./features/drop/DropOverlay";
import { FlowScreen } from "./features/flow/FlowScreen";
import { Toolbar } from "./features/toolbar/Toolbar";
import { defaultHost } from "./host";
import { Badge, Button } from "./ui";
import { cellPosition } from "./graph/metrics";
import { createWorkspace } from "./state/workspace";
import { TabBar } from "./features/tabs/TabBar";
import { createFileDrop } from "./state/drop";
import { createSamStatus } from "./state/sam";

/** The window: a toolbar over the flow, with the problems panel on top when asked for. */
export function App() {
  const host = defaultHost;
  const workspace = createWorkspace(host, { maxRuns, autosave, cell: cellPosition });
  const session = workspace.flow;
  const run = workspace.run;
  const drop = createFileDrop(host, { open: (path) => void session.openPath(path), canOpen: () => !run.running() });
  const sam = createSamStatus(host);
  const [showProblems, setShowProblems] = createSignal(false);
  // One side panel at a time: opening one closes the others.
  const [panel, setPanel] = createSignal<"preferences" | "guide" | "library" | null>(null);
  const toggle = (name: "preferences" | "guide" | "library") => setPanel(panel() === name ? null : name);
  const closePanel = () => setPanel(null);
  /** Takes the person to the card of an agent; false when the flow no longer has one. */
  const showAgent = (agent: string): boolean => {
    const card = session.graph()?.nodes.find((n) => n.kind === "agent" && n.title === agent);
    if (!card) return false;
    setGoTo({ id: card.id });
    closePanel();
    return true;
  };
  const [newProject, setNewProject] = createSignal(false);
  const [palette, setPalette] = createSignal(false);
  const [goTo, setGoTo] = createSignal<{ id: string } | null>(null);
  const creator = createProjectCreator(host, session);
  const [examplePaths, setExamplePaths] = createSignal<string[]>([]);
  host.listExamples().then(setExamplePaths, () => {});

  // Start as the person prefers. A file that is gone is forgotten, so the start screen does not offer it again.
  // After the first render: opening a flow writes state, which a component body may not do.
  onSettled(() => {
    const previous = lastFile();
    if (startup() === "last" && previous) void session.openPath(previous).then((opened) => !opened && forgetFile());
  });
  // Remember what was opened, except examples: their path changes with each install.
  createEffect(
    () => session.result()?.path,
    (path) => {
      if (path && !examplePaths().includes(path)) {
        rememberFile(path);
        rememberProject(path);
      }
    },
  );
  const problems = () => session.result()?.diagnostics ?? [];

  // The tour asks the app for what it needs on screen (a flow, editing on, a helper picked); it never reaches into it.
  async function takeTour(): Promise<void> {
    closePanel();
    const { startTour } = await import("./features/guide/tour");
    const wasEditing = session.arrange.editing();
    await startTour({
      finish: () => {
        if (!wasEditing && session.arrange.editing()) session.arrange.toggleEditing();
      },
      flow: async () => {
        const first = availableExamples(examplePaths())[0];
        if (!session.result() && first) await session.openPath(first.path);
      },
      edit: () => {
        if (!session.arrange.editing()) {
          session.arrange.toggleEditing();
          void session.editing.ensureAst();
        }
      },
      agent: () => {
        const card = session.graph()?.nodes.find((n) => n.kind === "agent");
        if (card) setGoTo({ id: card.id });
      },
    });
  }

  const commands = createCommands({
    flow: session,
    workspace,
    run,
    newProject: () => { creator.clearError(); setNewProject(true); },
    preferences: () => setPanel("preferences"),
    guide: () => setPanel("guide"),
    tour: () => void takeTour(),
    problems: () => setShowProblems(true),
    hasProblems: () => problems().length > 0,
    goToNode: (id) => setGoTo({ id }),
  });

  // One place for shortcuts: each command says its own keys. The palette opens with Ctrl/Cmd+K.
  const onKey = (event: KeyboardEvent) => {
    if (matchesShortcut(event, "mod+k")) {
      event.preventDefault();
      setPalette(!palette());
      return;
    }
    if (palette() || newProject()) return;
    // In a text box, Ctrl+Z is that box's own undo, not the flow's.
    const typing = event.target instanceof HTMLElement && event.target.matches("input, textarea");
    const command = commands().find((c) => c.keys && matchesShortcut(event, c.keys) && c.enabled() && !(typing && /^mod\+(shift\+)?z$/.test(c.keys)));
    if (command) {
      event.preventDefault();
      command.run();
    }
  };
  window.addEventListener("keydown", onKey);
  onCleanup(() => window.removeEventListener("keydown", onKey));

  return (
    <div class="app">
      <DropOverlay over={drop.over()} />
      <Toolbar sam={sam()} session={session} run={run} problems={problems().length} onProblems={() => setShowProblems(!showProblems())} onPreferences={() => toggle("preferences")} />
      <div class={["app__body", { "app__body--top": menuLayout() === "switcher" }]}>
      <Sidebar
        hasFlow={session.result() !== null}
        busy={run.running()}
        projects={recents()}
        current={session.result()?.path ?? null}
        running={workspace.tabs().filter((tab) => tab.run.running()).flatMap((tab) => tab.flow.result()?.path ?? [])}
        onPin={pinProject}
        onForget={forgetProject}
        examples={availableExamples(examplePaths())}
        onHome={() => session.close()}
        onNewProject={() => { creator.clearError(); setNewProject(true); }}
        onOpen={() => void session.open()}
        onOpenPath={(path) => void session.openPath(path)}
        onGuide={() => toggle("guide")}
        onLibrary={() => toggle("library")}
        onPreferences={() => toggle("preferences")}
      />
      <div class="app__column">
      <TabBar tabs={workspace.tabs()} active={workspace.active()} onSelect={workspace.select} onClose={(tab) => void workspace.closeTab(tab)} />
      <main class="app__canvas" data-tour="canvas">
        <FlowScreen goTo={goTo} session={session} run={run} start={{ last: lastFile(), examples: availableExamples(examplePaths()), onTour: tourSeen() ? undefined : () => void takeTour() }} />
        {panel() === "preferences" && <PreferencesPanel onClose={closePanel} />}
        {panel() === "library" && <LibraryPanel session={session} onShow={showAgent} onClose={closePanel} />}
        {panel() === "guide" && <GuidePanel onTour={() => void takeTour()} onClose={closePanel} />}
        {drop.rejected() && (
          <div class="app__run-error app__run-error--warn" role="alert">
            <Badge status="warn">Nothing opened</Badge>
            <p>{drop.rejected()}</p>
            <Button variant="ghost" size="sm" onClick={drop.dismiss}>Dismiss</Button>
          </div>
        )}
        {run.failure() && (
          <div class="app__run-error" role="alert">
            <Badge status="error">The run could not start</Badge>
            <p>{run.failure()}</p>
            <Button variant="ghost" size="sm" onClick={() => run.dismissFailure()}>Dismiss</Button>
          </div>
        )}
        {showProblems() && problems().length > 0 && <DiagnosticsPanel items={problems()} cardFor={(d) => session.cardAtLine(d.line)} onGo={(id) => { setGoTo({ id }); setShowProblems(false); }} onClose={() => setShowProblems(false)} />}
      </main>
      </div>
      </div>
      {palette() && <CommandPalette commands={commands().filter((c) => c.enabled())} uses={commandUses()} onUse={recordCommandUse} onClose={() => setPalette(false)} />}
      {newProject() && <NewProjectDialog creator={creator} onClose={() => setNewProject(false)} />}
    </div>
  );
}
