import { createSignal, onCleanup } from "solid-js";
import "./app.css";
import { DiagnosticsPanel } from "./features/diagnostics/DiagnosticsPanel";
import { FlowScreen } from "./features/flow/FlowScreen";
import { Toolbar } from "./features/toolbar/Toolbar";
import { defaultHost } from "./host";
import { createFlowSession } from "./state/flow";
import { createSamStatus } from "./state/sam";

/** The window: a toolbar over the flow, with the problems panel on top when asked for. */
export function App() {
  const host = defaultHost;
  const session = createFlowSession(host);
  const sam = createSamStatus(host);
  const [showProblems, setShowProblems] = createSignal(false);
  const problems = () => session.result()?.diagnostics ?? [];

  const onKey = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
      event.preventDefault();
      void session.open();
    }
  };
  window.addEventListener("keydown", onKey);
  onCleanup(() => window.removeEventListener("keydown", onKey));

  return (
    <div class="app">
      <Toolbar sam={sam()} session={session} problems={problems().length} onProblems={() => setShowProblems(!showProblems())} />
      <main class="app__canvas">
        <FlowScreen session={session} />
        {showProblems() && problems().length > 0 && <DiagnosticsPanel items={problems()} onClose={() => setShowProblems(false)} />}
      </main>
    </div>
  );
}
