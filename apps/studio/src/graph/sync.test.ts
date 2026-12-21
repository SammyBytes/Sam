import { describe, expect, test } from "bun:test";
import { syncEdges, syncNodes } from "./sync";

type N = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown>; selected?: boolean };
const card = (id: string, x: number, title: string): N => ({ id, type: "card", position: { x, y: 0 }, data: { kind: "agent", title } });
const sync = (list: N[], wanted: N[]) => syncNodes(list, wanted, (id) => !id.startsWith("draft:"), (n) => n.type === "card");

describe("updating the canvas in place", () => {
  test("unchanged cards are the very same objects, gone ones leave, drafts are left alone", () => {
    const a = card("a", 0, "A");
    const list = [a, card("b", 100, "B"), card("draft:1", 500, "D")];
    sync(list, [card("a", 0, "A")]);
    expect(list.map((n) => n.id)).toEqual(["a", "draft:1"]);
    expect(list[0]).toBe(a);
  });
  test("when ids move down a line, only the card on new ground is fresh, and a changed one is no longer selected", () => {
    // N is inserted before B: N takes B's old id, B gets the next one and keeps its place.
    const list = [card("5", 100, "B")];
    list[0]!.selected = true;
    sync(list, [card("5", 200, "N"), card("6", 100, "B")]);
    expect(list.find((n) => n.id === "5")!.data.fresh).toBe(true);
    expect(list.find((n) => n.id === "6")!.data.fresh).toBe(false);
    expect(list.find((n) => n.id === "5")!.selected).toBe(false);
  });
  test("edges are added, removed and replaced only when they differ", () => {
    const keep = { id: "a->b", label: "x" };
    const list = [keep, { id: "b->c", label: "y" }];
    syncEdges(list, [{ id: "a->b", label: "x" }, { id: "b->d", label: "z" }]);
    expect(list.map((e) => e.id)).toEqual(["a->b", "b->d"]);
    expect(list[0]).toBe(keep);
  });
});
