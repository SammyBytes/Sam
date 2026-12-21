import { onCleanup } from "solid-js";
import { useSolidFlow } from "@dschz/solid-flow";
import { useScreenToFlow } from "./screen";

/** Lets the rest of the app ask where a point of the window is on the canvas. Draws nothing. */
export function Bridge() {
  const { commands } = useSolidFlow();
  useScreenToFlow((point) => commands.screenToFlowPosition(point));
  onCleanup(() => useScreenToFlow(null));
  return null;
}
