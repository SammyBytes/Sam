// The one rule for what a card is really allowed, shared by the file, the inspector and the closed card.
import { describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { grantsOf, mayRunCommands } from "../core/grants";
import { patch } from "../core/graph";
import { migrate } from "../core/migrate";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import type { Flow, Step } from "../core/types";

type Card = { flow: Flow; id: string };

function card(extra: Partial<Step> = {}): Card {
  const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  return { flow: patch(made.flow, made.id, extra), id: made.id };
}

const step = ({ flow, id }: Card) => flow.steps[id]!;
const grants = (c: Card) => grantsOf(c.flow, step(c));
const NONE = { commands: false, web: false };

describe("effective grants", () => {
  test("a new card has none", () => {
    expect(grants(card())).toEqual(NONE);
  });

  test("commands, web or both", () => {
    expect(grants(card({ writes: "**", commands: true }))).toEqual({ commands: true, web: false });
    expect(grants(card({ web: true }))).toEqual({ commands: false, web: true });
    expect(grants(card({ writes: "**", commands: true, web: true }))).toEqual({ commands: true, web: true });
  });

  test("commands need permission to change files", () => {
    const reader = card({ commands: true });
    expect(mayRunCommands(step(reader))).toBe(false);
    expect(grants(reader)).toEqual(NONE);
    expect(mayRunCommands(step(card({ writes: "**" })))).toBe(true);
  });

  test("a flow without an edition has none", () => {
    const { flow, id } = card({ writes: "**", commands: true, web: true });
    const { edition: _, ...old } = flow;
    expect(grants({ flow: old as Flow, id })).toEqual(NONE);
  });

  test("an HTTP agent has none", () => {
    expect(grants(card({ provider: "openai", writes: "**", commands: true, web: true }))).toEqual(NONE);
  });

  test("a card moved to a provider that cannot write loses commands", () => {
    const { flow, id } = card({ writes: "**", commands: true });
    const moved = migrate(flow, [id], "opencode");
    expect(grants({ flow: moved, id })).toEqual(NONE);
    expect(toSb(moved)).not.toContain("allow_commands");
  });
});
