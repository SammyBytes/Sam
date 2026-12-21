import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { libraryOf } from "./library";
import { samAst } from "./rewrite/testing";

const TOUR = readFileSync(join(import.meta.dir, "../../../../examples/studio_tour.sb"), "utf8");

test("lists providers with the variables they read and the agents that use them", () => {
  const library = libraryOf(samAst(TOUR) as never);
  const openai = library.providers.find((p) => p.name === "OpenAI")!;
  expect(openai.vars).toEqual(["OPENAI_BASE_URL", "OPENAI_API_KEY"]);
  expect(openai.agents.length).toBeGreaterThan(0);
});

test("lists how each agent runs: a runner or a provider, and its model", () => {
  const library = libraryOf(samAst(TOUR) as never);
  expect(library.agents.some((a) => a.runs === "provider" && a.via === "OpenAI" && a.model)).toBe(true);
  expect(library.agents.some((a) => a.runs === "runner")).toBe(true);
});

test("lists schemas with their fields", () => {
  const triage = libraryOf(samAst(TOUR) as never).schemas.find((s) => s.name === "Triage")!;
  expect(triage.fields).toEqual([{ name: "needs_review", type: "boolean" }, { name: "summary", type: "string" }]);
});

test("lists the checks", () => {
  expect(libraryOf(samAst(TOUR) as never).checks).toEqual(["Lint", "Tests"]);
});
