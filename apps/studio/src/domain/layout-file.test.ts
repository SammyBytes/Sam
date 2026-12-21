import { describe, expect, test } from "bun:test";
import { draftsFor, emptyLayout, parseLayout, pathsOf, serializeLayout, spotsFor, withDrafts, withSpots } from "./layout-file";
import type { Plan } from "./plan";

const plan: Plan = {
  flow: "F",
  agents: 2,
  checks: 0,
  steps: [
    { kind: "agent", id: "F:3:3", agent: "A", variant: "safe" },
    { kind: "branch", id: "F:4:3", condition: "x", then: [{ kind: "agent", id: "F:5:5", agent: "B", variant: "safe" }], else: [] },
    { kind: "loop", id: "F:8:3", maxRounds: "2", body: [{ kind: "for", id: "F:9:5", iterator: "i", iterable: "xs", parallel: false, body: [{ kind: "check", id: "F:10:7", name: "C" }] }] },
  ],
};

describe("pathsOf", () => {
  test("a card's path is where it sits in the flow, not its id", () => {
    const paths = pathsOf(plan);
    expect(paths.get("start")).toBe("start");
    expect(paths.get("F:3:3")).toBe("0");
    expect(paths.get("F:5:5")).toBe("1.then.0");
    expect(paths.get("F:9:5")).toBe("2.body.0");
    expect(paths.get("F:10:7")).toBe("2.body.0.body.0");
  });
  test("the same flow edited elsewhere in the file keeps its paths", () => {
    const moved: Plan = { ...plan, steps: plan.steps.map((s) => ({ ...s, id: s.id.replace(/:(\d+):/, (_, n) => `:${Number(n) + 12}:`) })) };
    expect([...pathsOf(moved).values()]).toEqual([...pathsOf(plan).values()]);
  });
});

describe("the layout file", () => {
  test("positions are kept per flow and per direction and survive a round trip", () => {
    let layout = withSpots(emptyLayout(), "F", "down", { "0": { x: 10, y: 20 } });
    layout = withSpots(layout, "F", "right", { start: { x: 0, y: 5 } });
    const again = parseLayout(serializeLayout(layout));
    expect(spotsFor(again, "F", "down")).toEqual({ "0": { x: 10, y: 20 } });
    expect(spotsFor(again, "F", "right")).toEqual({ start: { x: 0, y: 5 } });
    expect(spotsFor(again, "Other", "down")).toEqual({});
  });
  test("clearing the last drawing leaves nothing to write", () => {
    const layout = withSpots(withSpots(emptyLayout(), "F", "down", { "0": { x: 1, y: 2 } }), "F", "down", {});
    expect(layout).toEqual(emptyLayout());
    expect(serializeLayout(layout)).toBeNull();
  });
  test("clearing one direction keeps the other", () => {
    let layout = withSpots(emptyLayout(), "F", "down", { "0": { x: 1, y: 2 } });
    layout = withSpots(layout, "F", "right", { "0": { x: 3, y: 4 } });
    expect(spotsFor(withSpots(layout, "F", "down", {}), "F", "right")).toEqual({ "0": { x: 3, y: 4 } });
  });
  test("anything unreadable is an empty layout, never an error", () => {
    for (const text of [null, "", "not json", "[]", '{"version":2,"flows":{}}', '{"version":1}', '{"version":1,"flows":null}']) expect(parseLayout(text)).toEqual(emptyLayout());
  });
  test("bad entries are dropped, good ones kept", () => {
    const text = '{"version":1,"flows":{"F":{"down":{"0":{"x":1,"y":2},"1":{"x":"a","y":2},"2":null},"up":{"0":{"x":9,"y":9}}}}}';
    expect(parseLayout(text)).toEqual({ version: 1, flows: { F: { down: { "0": { x: 1, y: 2 } } } } });
  });
});

describe("drafts", () => {
  const draft = { id: "d1", step: { kind: "agent" as const, agent: "A" }, x: 10, y: 20 };
  test("are kept in the layout and read back", () => {
    const text = serializeLayout(withDrafts(emptyLayout(), "F", [draft]));
    expect(draftsFor(parseLayout(text), "F")).toEqual([draft]);
  });
  test("a layout with only drafts is still worth keeping, and none left means nothing to keep", () => {
    expect(serializeLayout(withDrafts(emptyLayout(), "F", [draft]))).not.toBeNull();
    expect(serializeLayout(withDrafts(withDrafts(emptyLayout(), "F", [draft]), "F", []))).toBeNull();
  });
  test("moving cards keeps the drafts", () => {
    const layout = withSpots(withDrafts(emptyLayout(), "F", [draft]), "F", "down", { "0": { x: 1, y: 2 } });
    expect(draftsFor(layout, "F")).toEqual([draft]);
  });
  test("unreadable drafts are ignored", () => {
    const text = JSON.stringify({ version: 1, flows: {}, drafts: { F: [{ id: "x" }, { id: "y", step: { kind: "nope" }, x: 1, y: 1 }, draft] } });
    expect(draftsFor(parseLayout(text), "F")).toEqual([draft]);
  });
});
