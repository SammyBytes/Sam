import { Background, Controls, createEdgeStore, createNodeStore, SolidFlow } from "@dschz/solid-flow";
import "@dschz/solid-flow/style.css";
import type { Graph } from "../domain/layout";
import "./flow-theme.css";
import { PITCH_X, PITCH_Y } from "./metrics";
import { NodeCard } from "./NodeCard";

const nodeTypes = { card: NodeCard };

/** Draws a laid-out flow, read only: it can be panned and zoomed, not edited. */
export function FlowCanvas(props: { graph: Graph }) {
  const [nodes] = createNodeStore<typeof nodeTypes>(
    props.graph.nodes.map(({ id, col, row, ...data }) => ({
      id,
      type: "card",
      position: { x: col * PITCH_X, y: row * PITCH_Y },
      data,
    })),
  );
  const [edges] = createEdgeStore(
    props.graph.edges.map((edge) => ({ ...edge, type: "smoothstep" })),
  );
  return (
    <SolidFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.2}
      fitView
      fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
    >
      <Controls showLock={false} />
      <Background variant="dots" />
    </SolidFlow>
  );
}
