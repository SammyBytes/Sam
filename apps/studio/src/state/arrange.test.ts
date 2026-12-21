import { expect, test } from "bun:test";
import { createRoot, flush } from "solid-js";
import type { Plan } from "../domain/plan";
import { stubHost } from "../host/testing";
import { createArrangeSession } from "./arrange";

const plan = (line: number): Plan => ({
  flow: "F",
  agents: 2,
  checks: 0,
  steps: [
    { kind: "agent", id: `F:${line}:3`, agent: "A", variant: "safe" },
    { kind: "agent", id: `F:${line + 1}:3`, agent: "B", variant: "safe" },
  ],
});

test("moved cards are saved next to the file and found again by place, even after the file shifted", async () => {
  await createRoot(async (dispose) => {
    const saved: Array<[string, string | null]> = [];
    const session = createArrangeSession(stubHost({ writeLayout: async (path, text) => void saved.push([path, text]) }));
    await session.load("/a.sb");
    session.place(plan(5), "down", { "F:5:3": { x: 10.4, y: 20.6 } });
    flush();
    expect(saved[0]![0]).toBe("/a.sb");
    expect(JSON.parse(saved[0]![1]!).flows.F.down).toEqual({ "0": { x: 10, y: 21 } });
    // The same flow after lines were added above it: the card is still found.
    expect(session.spotsById(plan(40), "down")).toEqual({ "F:40:3": { x: 10, y: 21 } });
    expect(session.spotsById(plan(40), "right")).toEqual({});
    expect(session.moved(plan(5), "down")).toBe(true);
    dispose();
  });
});

test("resetting forgets the positions, removes the file and tells the canvas", async () => {
  await createRoot(async (dispose) => {
    const saved: Array<string | null> = [];
    const session = createArrangeSession(stubHost({ writeLayout: async (_p, text) => void saved.push(text) }));
    await session.load("/a.sb");
    session.place(plan(5), "down", { "F:5:3": { x: 1, y: 2 } });
    session.reset(plan(5), "down");
    flush();
    expect(saved.at(-1)).toBeNull();
    expect(session.moved(plan(5), "down")).toBe(false);
    expect(session.resets()).toBe(1);
    dispose();
  });
});

test("saved positions are read when a file is loaded, and forgotten when it is closed", async () => {
  await createRoot(async (dispose) => {
    const text = '{"version":1,"flows":{"F":{"down":{"1":{"x":7,"y":8}}}}}';
    const session = createArrangeSession(stubHost({ readLayout: async () => text }));
    await session.load("/a.sb");
    flush();
    expect(session.spotsById(plan(5), "down")).toEqual({ "F:6:3": { x: 7, y: 8 } });
    session.toggleEditing();
    session.forget();
    flush();
    expect(session.spotsById(plan(5), "down")).toEqual({});
    expect(session.editing()).toBe(false);
    dispose();
  });
});

test("a folder that cannot be read or written never stops the cards from moving", async () => {
  await createRoot(async (dispose) => {
    const session = createArrangeSession(stubHost({ readLayout: async () => { throw new Error("no"); }, writeLayout: async () => { throw new Error("read-only"); } }));
    await session.load("/a.sb");
    session.place(plan(5), "down", { "F:5:3": { x: 1, y: 2 } });
    flush();
    expect(session.spotsById(plan(5), "down")).toEqual({ "F:5:3": { x: 1, y: 2 } });
    dispose();
  });
});
