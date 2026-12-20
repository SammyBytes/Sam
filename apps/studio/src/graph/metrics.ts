import type { Direction } from "../domain/direction";
import tokens from "../tokens/tokens.json";

const px = (token: { $value: string }): number => Number.parseFloat(token.$value);

/** Card size and spacing come from the tokens, so the canvas and the CSS never disagree. */
export const CARD = px(tokens.primitive.size.card);
const GAP = px(tokens.primitive.space["8"]);

/** Room under a loop body for the arrow that returns to the start of the loop. */
export const RETURN = px(tokens.primitive.space["6"]);

/** Distance between the starts of two neighbouring cards, along the flow and across it. */
export const PITCH = CARD + 2 * GAP;

/** Where a grid cell goes on screen: the flow runs along `col`, lanes are stacked along `row`. */
export const cellPosition = (col: number, row: number, direction: Direction): { x: number; y: number } =>
  direction === "right" ? { x: col * PITCH, y: row * PITCH } : { x: row * PITCH, y: col * PITCH };
