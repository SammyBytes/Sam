import tokens from "../tokens/tokens.json";
import type { Direction } from "../domain/direction";
import type { Graph, GraphGroup } from "../domain/layout";
import { CARD, cellPosition, RETURN } from "./metrics";

const PAD = Number.parseFloat(tokens.primitive.space["3"].$value);

/** Distance from the edge of a card to the edge of its frame on the side of the return arrow. */
const below = (level: number): number => (PAD + RETURN) * (level + 1);

/** How far under the cards the return arrow runs: the middle of the lane left under the body. */
export const returnOffset = (level: number): number => below(level) - RETURN / 2;

export type Rect = { x: number; y: number; width: number; height: number };

/**
 * The frame around a loop card and its body: the box of all their cards, grown by
 * one step of padding per nesting level so an outer frame always encloses an inner one,
 * with extra room on the side where the return arrow runs (under the cards when the flow
 * goes right, to their right when it goes down). `at` says where a card is when it is not
 * on its grid cell (the person moved it).
 */
export function frameRect(group: GraphGroup, graph: Graph, direction: Direction, at?: (id: string) => { x: number; y: number } | undefined): Rect {
  const ids = new Set([group.id, ...group.members]);
  const spots = graph.nodes.filter((n) => ids.has(n.id)).map((n) => at?.(n.id) ?? cellPosition(n.col, n.row, direction));
  const pad = PAD * (group.level + 1);
  const lane = below(group.level) - pad;
  const left = Math.min(...spots.map((p) => p.x));
  const top = Math.min(...spots.map((p) => p.y));
  const right = Math.max(...spots.map((p) => p.x)) + CARD;
  const bottom = Math.max(...spots.map((p) => p.y)) + CARD;
  return {
    x: left - pad,
    y: top - pad,
    width: right - left + 2 * pad + (direction === "down" ? lane : 0),
    height: bottom - top + 2 * pad + (direction === "right" ? lane : 0),
  };
}
