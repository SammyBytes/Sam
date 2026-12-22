import { createEffect, type Accessor } from "solid-js";
import { Background, Controls, createEdgeStore, createNodeStore, MarkerType, SolidFlow } from "@dschz/solid-flow";
import "@dschz/solid-flow/style.css";
import type { Direction } from "../domain/direction";
import { isSlot, type Graph } from "../domain/layout";
import type { Draft } from "../domain/layout-file";
import type { Spot } from "../domain/layout-file";
import { frameRect, returnOffset } from "./frames";
import { Follow } from "./Follow";
import { LoopFrame } from "./LoopFrame";
import "./flow-theme.css";
import { CARD, cellPosition, PITCH } from "./metrics";
import { AddEdge } from "./AddEdge";
import { Bridge } from "./Bridge";
import { NodeCard } from "./NodeCard";
import { syncEdges, syncNodes } from "./sync";

const nodeTypes = { card: NodeCard, frame: LoopFrame };
const edgeTypes = { add: AddEdge };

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

type CanvasProps = {
  graph: Graph;
  direction: Direction;
  /** `extend` is true when a modifier key was held (shift, control or command): the card is added to the pick. */
  onSelect?: (id: string | null, extend?: boolean) => void;
  /** A right click on a card, with where it happened. */
  onCardMenu?: (id: string, x: number, y: number) => void;
  focus?: Accessor<{ id: string } | null>;
  /** Cards the person moved, by id; the others sit on their grid cell. */
  spots?: Record<string, Spot>;
  /** Whether the cards can be dragged. */
  arranging?: Accessor<boolean>;
  /** Called when a drag ends with where every card is now. */
  onArranged?: (spots: Record<string, Spot>) => void;
  /** Steps put on the canvas that are not connected to the flow yet. */
  drafts?: Accessor<Draft[]>;
  /** A draft was dragged somewhere. */
  onDraftMoved?: (id: string, spot: Spot) => void;
  /** An end of one card was dragged onto an end of another: `from` leads to `to` (ids of cards or `draft:<id>`). */
  onConnect?: (from: string, to: string, out?: "then" | "else") => void;
  /** Delete or Backspace with cards selected (ids of cards or `draft:<id>`). The canvas itself removes nothing. */
  onRemove?: (ids: string[]) => void;
  /** Changes each time the cards are to go back to their grid cells. */
  resets?: Accessor<number>;
};

const draftKind = (step: Draft["step"]) => step.kind;
const draftTitle = (step: Draft["step"]): string => (step.kind === "agent" ? step.agent : step.kind === "check" ? step.check : step.kind === "branch" ? "If" : step.kind === "for" ? "For each" : "Loop");
const DRAFT = "draft:";

/** Draws a laid-out flow: it can be panned and zoomed, and its cards dragged when arranging. */
export function FlowCanvas(props: CanvasProps) {
  /** The frames and cards of the drawing as it is now. Frames go first and sit behind the cards (outer ones furthest). */
  const drawn = () => {
    const frames = props.graph.groups.map((group) => {
      const { x, y, width, height } = frameRect(group, props.graph, props.direction, (id) => props.spots?.[id]);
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
    /** A card on its grid cell; an empty place (slot) beside the card that owns it, as far from it as the grid would put it. */
    const slotPosition = (id: string, col: number, row: number) => {
      const owner = isSlot(id) ? props.graph.nodes.find((n) => n.id === id.split("#")[0]) : undefined;
      const base = cellPosition(col, row, props.direction);
      if (!owner) return base;
      const there = props.spots?.[owner.id] ?? cellPosition(owner.col, owner.row, props.direction);
      const was = cellPosition(owner.col, owner.row, props.direction);
      return { x: there.x + base.x - was.x, y: there.y + base.y - was.y };
    };
    const cards = props.graph.nodes.map(({ id, col, row, ...data }) => ({
      id,
      type: "card" as const,
      position: props.spots?.[id] ?? slotPosition(id, col, row),
      data: { ...data, direction: props.direction },
    }));
    return [...frames, ...cards];
  };
  const [nodes, setNodes] = createNodeStore<typeof nodeTypes>(drawn());
  const draftNode = (d: Draft, direction: Direction) => ({
    id: `${DRAFT}${d.id}`,
    type: "card" as const,
    position: { x: d.x, y: d.y },
    data: { kind: draftKind(d.step), title: draftTitle(d.step), detail: "Not connected yet", direction, draft: true },
  });
  // Drafts come and go as the person drops and removes them; the cards of the flow are not rebuilt for that.
  createEffect(() => props.drafts?.() ?? [], (list) => {
    setNodes((draft) => {
      const wanted = new Set(list.map((d) => `${DRAFT}${d.id}`));
      for (let i = draft.length - 1; i >= 0; i--) if (draft[i]!.id.startsWith(DRAFT) && !wanted.has(draft[i]!.id)) draft.splice(i, 1);
      for (const d of list) if (!draft.some((n) => n.id === `${DRAFT}${d.id}`)) draft.push(draftNode(d, props.direction));
    });
  });
  /** Where every card is now. */
  const spotsNow = (): Record<string, Spot> =>
    Object.fromEntries(nodes.filter((n) => n.type === "card" && !n.id.startsWith(DRAFT)).map((n) => [n.id, { x: n.position.x, y: n.position.y }]));
  /** Frames are drawn around their cards: when a card moves, they follow. */
  const refit = () => {
    const at = spotsNow();
    setNodes((draft) => {
      for (const group of props.graph.groups) {
        const frame = draft.find((n) => n.id === `frame:${group.id}`);
        if (!frame) continue;
        const { x, y, width, height } = frameRect(group, props.graph, props.direction, (id) => at[id]);
        frame.position = { x, y };
        (frame.data as { width: number; height: number }) = { width, height };
      }
    });
  };
  // Put back on the grid when asked (not on the first run: that is the drawing as it opens).
  createEffect(
    () => props.resets?.() ?? 0,
    (count) => {
      if (count === 0) return;
      setNodes((draft) => {
        for (const spec of props.graph.nodes) {
          const card = draft.find((n) => n.id === spec.id);
          if (card) card.position = cellPosition(spec.col, spec.row, props.direction);
        }
      });
      refit();
    },
  );
  const arrow = { type: MarkerType.ArrowClosed };
  const lines = () => {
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
    // A line out of a decision leaves from its true or false output, which is labelled on the card, not on the line.
    const straight = props.graph.edges.map(({ out, ...edge }) => {
      const from = out ?? (edge.label === "then" || edge.label === "else" ? edge.label : undefined);
      return { ...edge, ...(from ? { sourceHandle: from, label: undefined } : {}), type: "add" as const, markerEnd: arrow };
    });
    return [...straight, ...returns];
  };
  const [edges, setEdges] = createEdgeStore<typeof edgeTypes>(lines());
  // A change to the flow (a step added, removed, moved) updates the canvas where it differs; it is never rebuilt.
  createEffect(
    () => ({ cards: drawn(), lines: lines() }),
    (next) => {
      setNodes((draft) => syncNodes(draft as never, next.cards as never, (id) => !id.startsWith(DRAFT), (n) => n.type === "card"));
      setEdges((draft) => syncEdges(draft as never, next.lines as never));
    },
    { defer: true },
  );
  return (
    <SolidFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={props.arranging?.() ?? false}
      onNodeDrag={refit}
      onNodeDragStop={() => {
        for (const n of nodes) if (n.id.startsWith(DRAFT)) props.onDraftMoved?.(n.id.slice(DRAFT.length), { x: n.position.x, y: n.position.y });
        refit();
        props.onArranged?.(spotsNow());
      }}
      class={props.arranging?.() ? "flow--editing" : undefined}
      nodesConnectable={props.arranging?.() ?? false}
      // Only a new step can be connected to a card (either way round): the flow's own cards are connected by what the file says.
      // A decision's true and false outputs lead to a new step only.
      isValidConnection={(c) => c.source !== c.target && (c.source.startsWith(DRAFT) !== c.target.startsWith(DRAFT)) && (!c.sourceHandle || ((c.sourceHandle === "then" || c.sourceHandle === "else") && c.target.startsWith(DRAFT))) && !c.targetHandle}
      onConnect={(c) => props.onConnect?.(c.source, c.target, c.sourceHandle === "then" || c.sourceHandle === "else" ? c.sourceHandle : undefined)}
      deleteKey={["Delete", "Backspace"]}
      // What is on the canvas is what the file says: never let the library take a card off by itself.
      onBeforeDelete={async ({ nodes: gone }) => {
        if (gone.length > 0) props.onRemove?.(gone.map((n) => n.id));
        return false;
      }}
      onNodeClick={({ node, event }) => props.onSelect?.(node.id, event instanceof MouseEvent && (event.shiftKey || event.ctrlKey || event.metaKey))}
      onNodeContextMenu={({ node, event }) => {
        if (!(props.arranging?.() ?? false)) return;
        event.preventDefault();
        props.onCardMenu?.(node.id, event.clientX, event.clientY);
      }}
      onPaneClick={() => props.onSelect?.(null)}
      minZoom={0.2}
      fitView={fitsReadably(props.graph, props.direction)}
      fitViewOptions={{ maxZoom: 1, padding: 0.3 }}
      initialViewport={startViewport(props.direction)}
    >
      <Bridge />
      <Follow graph={props.graph} direction={props.direction} focus={props.focus} />
      <Controls showLock={false} />
      <Background variant="dots" />
    </SolidFlow>
  );
}
