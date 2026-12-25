// The end may hand over several pieces of data.
import { expect, test } from "bun:test";
import { Parser, tokenize } from "@sam-lang/compiler";
import { starter } from "../core/compose";
import { dataFor } from "../core/data";
import { rename } from "../core/graph";
import { resultsOf, toggleResult } from "../core/results";
import { toSb } from "../core/sb";
import { readEvent } from "../core/events";

const f = starter("fix");
const flow = () => {
  const end = Object.values(f.steps).find((s) => s.kind === "end")!;
  return { f, end, data: dataFor(f, end.id) };
};
const withResult = (result: string) => {
  const { f, end } = flow();
  return { ...f, steps: { ...f.steps, [end.id]: { ...end, result } } };
};

test("choosing adds and takes away", () => {
  expect(toggleResult(toggleResult("", "a.x"), "b.y")).toBe("a.x|b.y");
  expect(toggleResult("a.x|b.y", "a.x")).toBe("b.y");
});

test("several come out as one text with a title each, and one stays as it is", () => {
  const { data } = flow();
  expect(data.length).toBeGreaterThan(1);
  const several = toSb(withResult(data.map((d) => d.ref).join("|")));
  expect(several).toMatch(/return `## .+\n\$\{/);
  expect(several.match(/## /g)!.length).toBe(data.length);
  expect(several).not.toContain("ref(");
  expect(() => new Parser(tokenize(several)).parse()).not.toThrow();
  expect(toSb(withResult(data[0]!.ref))).not.toContain("return `");
});

test("renaming a step keeps every chosen piece", () => {
  const { data } = flow();
  const picked = data.slice(0, 2).map((d) => d.ref);
  const step = data[1]!.step;
  const renamed = rename(withResult(picked.join("|")), step.id, "Other");
  const end = Object.values(renamed.steps).find((s) => s.kind === "end")!;
  expect(resultsOf(end.result)).toHaveLength(2);
  expect(end.result).toContain("Other.");
});

test("a Claude agent that only reads is held to the project's folder", () => {
  const sb = toSb(starter("fix"));
  const blocks = sb.split("\n}").filter((b) => b.includes("\nagent ") || b.startsWith("agent "));
  const writers = blocks.filter((b) => b.includes("allow_writes"));
  expect(blocks.length).toBeGreaterThan(writers.length);
  for (const b of blocks) expect(b).toContain(writers.includes(b) ? 'permission_mode: "acceptEdits"' : 'permission_mode: "dontAsk"');
});

test("a list can be walked several at a time, and only the agents asked may search the web", () => {
  const flow = starter("fix");
  const agent = Object.values(flow.steps).find((s) => s.kind === "agent")!;
  agent.web = true;
  const sb = toSb(flow);
  expect(sb.match(/allowed_tools: "WebSearch, WebFetch"/g)).toHaveLength(1);
  const each = { ...agent, id: "e", kind: "each" as const, name: "Every one", list: "", item: "one", parallel: 5 };
  flow.steps.e = each;
  flow.links = [{ from: "start", out: "next", to: "e" }];
  expect(toSb(flow)).toContain("with { parallel: 5, ordered: true }");
});

test("what two agents going at once say is kept apart", () => {
  expect(readEvent('{"type":"step:end","name":"A","ok":true,"worker":3}')).toMatchObject({ worker: 3 });
});
