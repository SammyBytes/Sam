// The files the person points at reach every agent's task.
import { expect, test } from "bun:test";
import { insert } from "../core/compose";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";

const agent = () => {
  const made = insert(emptyFlow(), "ai-claude", { x: 200, y: 0 }, { id: "start", out: "next" });
  return patch(made.flow, made.id, { prompt: "Review it" });
};

test("names the files to look at first, without letting a name become code", () => {
  const sb = toSb({ ...agent(), folder: "/home/x/app", focus: ["src/page.tsx", "a`${b}`.ts"] });

  expect(sb).toContain("Look at these first, with your tools: src/page.tsx, ab.ts");
  expect(sb).not.toContain("/home/x/app");
});

test("says nothing about files when none were picked", () => {
  expect(toSb(agent())).not.toContain("Look at these first");
});
