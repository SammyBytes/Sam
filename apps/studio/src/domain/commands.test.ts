import { describe, expect, test } from "bun:test";
import { matchesShortcut, rankCommands, showShortcut, suggestCommands } from "./commands";

const key = (key: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "shiftKey" | "altKey", boolean>> = {}) =>
  ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe("matchesShortcut", () => {
  test("mod is Ctrl or Cmd, and the key ignores case", () => {
    expect(matchesShortcut(key("o", { ctrlKey: true }), "mod+o")).toBe(true);
    expect(matchesShortcut(key("O", { metaKey: true }), "mod+o")).toBe(true);
  });
  test("a missing or extra modifier is a different shortcut", () => {
    expect(matchesShortcut(key("o"), "mod+o")).toBe(false);
    expect(matchesShortcut(key("o", { ctrlKey: true, shiftKey: true }), "mod+o")).toBe(false);
    expect(matchesShortcut(key("o", { ctrlKey: true, altKey: true }), "mod+o")).toBe(false);
    expect(matchesShortcut(key("Escape", { ctrlKey: true }), "escape")).toBe(false);
  });
  test("shift can be required", () => {
    expect(matchesShortcut(key("P", { ctrlKey: true, shiftKey: true }), "mod+shift+p")).toBe(true);
  });
  test("a bare key matches without modifiers", () => {
    expect(matchesShortcut(key("Escape"), "escape")).toBe(true);
  });
});

test("showShortcut reads naturally on each system", () => {
  expect(showShortcut("mod+o", false)).toBe("Ctrl O");
  expect(showShortcut("mod+shift+k", true)).toBe("⌘ ⇧ K");
  expect(showShortcut("escape", false)).toBe("Esc");
});

describe("rankCommands", () => {
  const list = [{ title: "Open flow" }, { title: "New project" }, { title: "Run the flow" }, { title: "Toggle theme" }, { title: "Go to Reviewer" }];
  const titles = (q: string) => rankCommands(list, q).map((c) => c.title);

  test("an empty query keeps everything in order", () => {
    expect(titles("  ")).toEqual(list.map((c) => c.title));
  });
  test("the start of a word beats the middle of one, which beats scattered letters", () => {
    expect(titles("flow")).toEqual(["Open flow", "Run the flow"]);
    expect(titles("prj")).toEqual(["New project"]);
  });
  test("a word start ranks above a hit inside a word", () => {
    expect(titles("the")).toEqual(["Run the flow", "Toggle theme"]);
  });
  test("nothing matches nonsense", () => {
    expect(titles("zzz")).toEqual([]);
  });
  test("ties keep the original order", () => {
    expect(rankCommands([{ title: "Go to A" }, { title: "Go to B" }], "go")).toEqual([{ title: "Go to A" }, { title: "Go to B" }]);
  });
});

describe("suggestCommands", () => {
  const list = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id }));
  test("the most used come first, then the rest in order, five by default", () => {
    expect(suggestCommands(list, { f: 9, c: 2 }).map((c) => c.id)).toEqual(["f", "c", "a", "b", "d"]);
  });
  test("with no use at all, it is the first five", () => {
    expect(suggestCommands(list, {}).map((c) => c.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
  test("equal counts keep the original order, and a command that is not offered is ignored", () => {
    expect(suggestCommands(list.slice(0, 3), { z: 50, b: 1, a: 1 }, 2).map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("the Control key and Tab", () => {
  const press = (o: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }>) => ({ key: "Tab", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });
  test("ctrl+tab is Control+Tab, and shift makes it the other direction", () => {
    expect(matchesShortcut(press({ ctrlKey: true }), "ctrl+tab")).toBe(true);
    expect(matchesShortcut(press({ ctrlKey: true, shiftKey: true }), "ctrl+tab")).toBe(false);
    expect(matchesShortcut(press({ ctrlKey: true, shiftKey: true }), "ctrl+shift+tab")).toBe(true);
  });
  test("ctrl is never Cmd, while mod is either", () => {
    expect(matchesShortcut(press({ metaKey: true }), "ctrl+tab")).toBe(false);
    expect(matchesShortcut(press({ metaKey: true, key: "1" }), "mod+1")).toBe(true);
  });
  test("systems that name Shift+Tab by itself still match", () => {
    expect(matchesShortcut(press({ key: "ISO_Left_Tab", ctrlKey: true, shiftKey: true }), "ctrl+shift+tab")).toBe(true);
    expect(matchesShortcut(press({ key: "Backtab", ctrlKey: true, shiftKey: true }), "ctrl+shift+tab")).toBe(true);
  });
  test("the physical Tab key counts even when the key is named something else", () => {
    expect(matchesShortcut({ ...press({ key: "Unidentified", ctrlKey: true, shiftKey: true }), code: "Tab" }, "ctrl+shift+tab")).toBe(true);
  });
  test("how they read", () => {
    expect(showShortcut("ctrl+shift+tab", false)).toBe("Ctrl Shift Tab");
    expect(showShortcut("ctrl+tab", true)).toBe("⌃ Tab");
    expect(showShortcut("mod+0", false)).toBe("Ctrl 0");
  });
});

test("a shifted digit is found by its key, whatever symbol the keyboard writes", () => {
  const press = { key: "!", code: "Digit1", ctrlKey: true, metaKey: false, shiftKey: true, altKey: false };
  expect(matchesShortcut(press, "mod+shift+1")).toBe(true);
  expect(matchesShortcut(press, "mod+1")).toBe(false);
});
