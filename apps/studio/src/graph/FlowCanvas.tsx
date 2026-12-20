import { Background, Controls, createEdgeStore, createNodeStore, SolidFlow } from "@dschz/solid-flow";
import "@dschz/solid-flow/style.css";
import type { Graph } from "../domain/layout";
import { frameRect } from "./frames";
import { LoopFrame } from "./LoopFrame";
import "./flow-theme.css";
import { PITCH_X, PITCH_Y } from "./metrics";
import { NodeCard } from "./NodeCard";

const nodeTypes = { card: NodeCard, frame: LoopFrame };

/** Draws a laid-out flow, read only: it can be panned and zoomed, not edited. */
export function FlowCanvas(props: { graph: Graph }) {
  // Frames go first and sit behind the cards; a bigger (outer) frame sits behind a smaller one.
  const frames = props.graph.groups.map((group) => {
    const { x, y, width, height } = frameRect(group, props.graph);
    return {
      id: `frame:${group.id}`,
      type: "frame" as const,
      position: { x, y },
      data: { width, height },
      zIndex: -(group.level + 1),
      selectable: false,
      draggable: false,
      focusable: false,
    };
  });
  const [nodes] = createNodeStore<typeof nodeTypes>([
    ...frames,
    ...props.graph.nodes.map(({ id, col, row, ...data }) => ({
      id,
      type: "card" as const,
      position: { x: col * PITCH_X, y: row * PITCH_Y },
      data,
    })),
  ]);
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
