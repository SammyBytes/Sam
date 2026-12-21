import type { XYPosition } from "@dschz/solid-flow";

/** Turns a point of the window into a point of the canvas; set by the canvas that is on screen. */
let convert: ((point: XYPosition) => XYPosition) | null = null;
export const useScreenToFlow = (fn: ((point: XYPosition) => XYPosition) | null): void => {
  convert = fn;
};
/** Where a point of the window falls on the canvas, or null when no canvas is on screen. */
export const flowPointAt = (clientX: number, clientY: number): XYPosition | null => convert?.({ x: clientX, y: clientY }) ?? null;
