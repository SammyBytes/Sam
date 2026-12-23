import { describe, expect, test } from "bun:test";
import { closeTop, modalOpen, pressedOutside, push } from "../ui/layers";

/** Layers that say in which order they were closed. */
function opened(...names: string[]) {
  const closed: string[] = [];
  const off = new Map<string, () => void>();
  for (const name of names) off.set(name, push({ close: () => { closed.push(name); off.get(name)!(); }, modal: name.startsWith("dialog") }));
  return { closed, off };
}

describe("what is open over what", () => {
  test("Escape closes the last one opened, one at a time", () => {
    const { closed } = opened("panel", "dialog", "list");
    expect([closeTop(), closeTop(), closeTop(), closeTop()]).toEqual([true, true, true, false]);
    expect(closed).toEqual(["list", "dialog", "panel"]);
  });

  test("one that goes away by itself leaves the rest in order", () => {
    const { closed, off } = opened("panel", "dialog");
    off.get("panel")!();
    closeTop();
    expect(closed).toEqual(["dialog"]);
    expect(closeTop()).toBe(false);
  });

  test("only a dialog takes the keys from what is behind", () => {
    const { off } = opened("panel");
    expect(modalOpen()).toBe(false);
    const dialog = push({ close: () => {}, modal: true });
    expect(modalOpen()).toBe(true);
    dialog();
    off.get("panel")!();
  });

  test("a press outside closes the floating ones it is not part of", () => {
    const closed: string[] = [];
    const node = {} as Node;
    const floating = (name: string, holds: boolean) => push({ close: () => closed.push(name), inside: () => ({ contains: () => holds }) as unknown as Element });
    const offs = [floating("menu", false), floating("list", true), push({ close: () => closed.push("panel") })];
    pressedOutside(node);
    expect(closed).toEqual(["menu"]);
    offs.forEach((off) => off());
  });
});
