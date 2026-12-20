import tokens from "../tokens/tokens.json";
import type { Graph, GraphGroup } from "../domain/layout";
import { CARD, PITCH_X, PITCH_Y } from "./metrics";

const PAD = Number.parseFloat(tokens.primitive.space["3"].$value);

export type Rect = { x: number; y: number; width: number; height: number };

/**
 * The frame around a loop card and its body: the box of all their cards, grown by
 * one step of padding per nesting level so an outer frame always encloses an inner one.
 */
export function frameRect(group: GraphGroup, graph: Graph): Rect {
  const ids = new Set([group.id, ...group.members]);
  const cards = graph.nodes.filter((n) => ids.has(n.id));
  const pad = PAD * (group.level + 1);
  const left = Math.min(...cards.map((n) => n.col)) * PITCH_X;
  const top = Math.min(...cards.map((n) => n.row)) * PITCH_Y;
  const right = Math.max(...cards.map((n) => n.col)) * PITCH_X + CARD;
  const bottom = Math.max(...cards.map((n) => n.row)) * PITCH_Y + CARD;
  return { x: left - pad, y: top - pad, width: right - left + 2 * pad, height: bottom - top + 2 * pad };
}
