import { createEffect, useContext, type Accessor } from "solid-js";
import { useSolidFlow, useViewport } from "@dschz/solid-flow";
import type { Direction } from "../domain/direction";
import type { Graph } from "../domain/layout";
import { CARD, cellPosition } from "./metrics";
import { RunContext } from "./run-context";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** How long the camera takes to reach the next call, in milliseconds (the `slow` motion token is 400). */
const GLIDE_MS = 400;

/** Moves the camera to each call as it starts, and to a card when asked, keeping the zoom the person chose. Draws nothing. */
export function Follow(props: { graph: Graph; direction: Direction; focus?: Accessor<{ id: string } | null> }) {
  const run = useContext(RunContext);
  const { commands } = useSolidFlow();
  const viewport = useViewport();
  const glideTo = (id: string | null | undefined) => {
    const node = id ? props.graph.nodes.find((n) => n.id === id) : undefined;
    if (!node) return;
    const spot = cellPosition(node.col, node.row, props.direction);
    void commands.setCenter(spot.x + CARD / 2, spot.y + CARD / 2, { zoom: viewport().zoom, duration: reducedMotion() ? 0 : GLIDE_MS });
  };
  createEffect(() => run?.().active ?? null, glideTo);
  // Also when asked from outside (the command palette): each request is a new object, so asking twice for one card glides twice.
  createEffect(() => props.focus?.() ?? null, (request) => glideTo(request?.id));
  return null;
}
