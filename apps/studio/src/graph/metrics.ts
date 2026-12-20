import tokens from "../tokens/tokens.json";

const px = (token: { $value: string }): number => Number.parseFloat(token.$value);

/** Card size and spacing come from the tokens, so the canvas and the CSS never disagree. */
export const CARD = px(tokens.primitive.size.card);
const GAP = px(tokens.primitive.space["8"]);

export const PITCH_X = CARD + 2 * GAP;
export const PITCH_Y = CARD + GAP;
