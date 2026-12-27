// The run sheet says when nobody will receive the text being typed, and can hand it over.
import { expect, test } from "bun:test";
import { insert } from "../core/compose";
import { patch } from "../core/graph";
import { giveInput, inputReaches } from "../core/input";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";

const agent = (prompt: string) => {
  const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  return patch(made.flow, made.id, { prompt });
};

test("instructions that name no data leave the text out, until it is handed over", () => {
  const flow = agent("Review the project");

  expect(inputReaches(flow)).toBe(false);
  expect(inputReaches(giveInput(flow))).toBe(true);
  expect(toSb(giveInput(flow))).toMatch(/\$\{texto?\}/);
});

test("an agent with no instructions gets the text", () => {
  expect(inputReaches(agent(""))).toBe(true);
});
