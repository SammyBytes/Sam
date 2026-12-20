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

const [nodes] = createNodeStore([
  { id: "in", type: "input", data: { label: "Input" }, position: { x: 0, y: 0 } },
  { id: "agent", type: "default", data: { label: "Agent" }, position: { x: 160, y: 90 } },
  { id: "out", type: "output", data: { label: "Return" }, position: { x: 320, y: 180 } },
]);
const [edges] = createEdgeStore([
  { id: "in-agent", source: "in", target: "agent" },
  { id: "agent-out", source: "agent", target: "out" },
]);

/** Scaffold screen: proves the sidecar answers and the graph renders. */
export function App() {
  const [version, setVersion] = createSignal("checking sam…");
  invoke<string>("sam_version")
    .then((v) => setVersion(`sam ${v}`))
    .catch(() => setVersion("sam sidecar unavailable"));

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <SolidFlow nodes={nodes} edges={edges} fitView>
        <Controls />
        <Background variant="dots" />
      </SolidFlow>
      <div data-testid="sam-version" style={{ position: "fixed", top: "8px", left: "8px", color: "#9ca3af", "font-family": "monospace" }}>
        {version()}
      </div>
    </div>
  );
}
