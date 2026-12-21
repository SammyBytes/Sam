import { describe, expect, test } from "bun:test";
import { matchesShortcut, rankCommands, showShortcut } from "./commands";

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
