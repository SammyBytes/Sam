import type { Accessor } from "solid-js";
import { Background, Controls, createEdgeStore, createNodeStore, MarkerType, SolidFlow } from "@dschz/solid-flow";
import "@dschz/solid-flow/style.css";
import type { Direction } from "../domain/direction";
import type { Graph } from "../domain/layout";
import { frameRect, returnOffset } from "./frames";
import { Follow } from "./Follow";
import { LoopFrame } from "./LoopFrame";
import "./flow-theme.css";
import { CARD, cellPosition, PITCH } from "./metrics";
import { NodeCard } from "./NodeCard";

const nodeTypes = { card: NodeCard, frame: LoopFrame };

/** Below this zoom, cards stop being readable. */
const READABLE_ZOOM = 0.7;
const OPEN_ZOOM = 0.8;

/** Short flows fit the window; long ones open at their start, readable, to be panned. */
const fitsReadably = (graph: Graph, direction: Direction): boolean => {
  const length = Math.max(...graph.nodes.map((n) => n.col)) * PITCH + CARD;
  const room = direction === "down" ? window.innerHeight : window.innerWidth;
  return length * READABLE_ZOOM <= room;
};

/** Where a long flow opens: the start card in view (centred across, near the top or left). */
const startViewport = (direction: Direction) =>
  direction === "down"
    ? { x: window.innerWidth / 2 - (CARD / 2) * OPEN_ZOOM, y: 40, zoom: OPEN_ZOOM }
    : { x: 48, y: 160, zoom: OPEN_ZOOM };

/** Draws a laid-out flow, read only: it can be panned and zoomed, not edited. */
export function FlowCanvas(props: { graph: Graph; direction: Direction; onSelect?: (id: string | null) => void; focus?: Accessor<{ id: string } | null> }) {
  // Frames go first and sit behind the cards; a bigger (outer) frame sits behind a smaller one.
  const frames = props.graph.groups.map((group) => {
    const { x, y, width, height } = frameRect(group, props.graph, props.direction);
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
      position: cellPosition(col, row, props.direction),
      data: { ...data, direction: props.direction },
    })),
  ]);
  const arrow = { type: MarkerType.ArrowClosed };
  // Every loop body returns to its loop card, so a loop reads as a loop and not as a line.
  const returns = props.graph.groups.flatMap((group) =>
    group.ends.map((end) => ({
      id: `return:${end}->${group.id}`,
      source: end,
      sourceHandle: "loop-out",
      target: group.id,
      targetHandle: "loop-in",
      type: "smoothstep" as const,
      label: group.kind === "for" ? "next item" : "next round",
      markerEnd: arrow,
      pathOptions: { offset: returnOffset(group.level), borderRadius: 16 },
      class: "graph-return",
    })),
  );
  const [edges] = createEdgeStore([
    ...props.graph.edges.map((edge) => ({ ...edge, type: "smoothstep" as const, markerEnd: arrow })),
    ...returns,
  ]);
  return (
    <SolidFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      onNodeClick={({ node }) => props.onSelect?.(node.id)}
      onPaneClick={() => props.onSelect?.(null)}
      minZoom={0.2}
      fitView={fitsReadably(props.graph, props.direction)}
      fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
      initialViewport={startViewport(props.direction)}
    >
      <Follow graph={props.graph} direction={props.direction} focus={props.focus} />
      <Controls showLock={false} />
      <Background variant="dots" />
    </SolidFlow>
  );
}
