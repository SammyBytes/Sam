import {
  Background,
  Controls,
  createEdgeStore,
  createNodeStore,
  SolidFlow,
} from "@dschz/solid-flow";
import "@dschz/solid-flow/style.css";
import { invoke } from "@tauri-apps/api/core";
import { createSignal } from "solid-js";
import "./app.css";
import "./graph/flow-theme.css";
import { theme, toggleTheme } from "./state/theme";
import { Badge, Button, type Status } from "./ui";

const [nodes] = createNodeStore([
  { id: "in", type: "input", data: { label: "Input" }, position: { x: 0, y: 0 } },
  { id: "agent", type: "default", data: { label: "Agent" }, position: { x: 160, y: 90 } },
  { id: "out", type: "output", data: { label: "Return" }, position: { x: 320, y: 180 } },
]);
const [edges] = createEdgeStore([
  { id: "in-agent", source: "in", target: "agent" },
  { id: "agent-out", source: "agent", target: "out" },
]);

type SamState = { status: Status; text: string };

/** Scaffold shell: real chrome around a sample graph, until flows can be opened. */
export function App() {
  const [sam, setSam] = createSignal<SamState>({ status: "idle", text: "checking sam" });
  invoke<string>("sam_version")
    .then((v) => setSam({ status: "ok", text: `sam ${v}` }))
    .catch(() => setSam({ status: "error", text: "sam unavailable" }));

  return (
    <div class="app">
      <header class="app__bar">
        <span class="app__brand">Sam Studio</span>
        <Badge status={sam().status}>{sam().text}</Badge>
        <span class="app__spacer" />
        <Button
          variant="ghost"
          icon={theme() === "dark" ? "sun" : "moon"}
          label="Toggle theme"
          onClick={toggleTheme}
        />
        <Button variant="signal" icon="play" disabled>Run</Button>
      </header>
      <main class="app__canvas">
        <SolidFlow nodes={nodes} edges={edges} fitView>
          <Controls />
          <Background variant="dots" />
        </SolidFlow>
      </main>
    </div>
  );
}
