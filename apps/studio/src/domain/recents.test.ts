import { describe, expect, test } from "bun:test";
import { ago, forget, folderOf, initials, parseRecents, projectName, sections, togglePin, touch, type Recent } from "./recents";

const at = (file: string, when: number, pinned = false): Recent => ({ file, at: when, pinned });

describe("a project is its folder", () => {
  test("is named after it, on either kind of path", () => {
    expect(projectName("/home/a/pr-review/main.sb")).toBe("pr-review");
    expect(projectName("C:\\work\\demo\\main.sb")).toBe("demo");
    expect(projectName("main.sb")).toBe("main.sb");
    expect(folderOf("/a/b/c.sb")).toBe("/a/b");
  });

  test("opening another file of it moves the same entry to the front, still pinned", () => {
    const list = [at("/p/one/main.sb", 1, true), at("/p/two/main.sb", 2)];
    expect(touch(list, "/p/one/other.sb", 9)).toEqual([at("/p/one/other.sb", 9, true), at("/p/two/main.sb", 2)]);
  });
});

describe("the list", () => {
  test("keeps every pinned project and drops the oldest loose ones", () => {
    let list = [at("/p/kept/main.sb", 0, true)];
    for (let i = 0; i < 50; i++) list = touch(list, `/p/${i}/main.sb`, i + 1);
    expect(list).toHaveLength(31);
    expect(list.some((r) => r.pinned)).toBe(true);
    expect(list[0]!.file).toBe("/p/49/main.sb");
  });

  test("shows pinned apart and at most eight recent, latest first", () => {
    let list: Recent[] = [];
    for (let i = 0; i < 12; i++) list = touch(list, `/p/${i}/main.sb`, i);
    const got = sections(togglePin(list, "/p/0/main.sb"));
    expect(got.pinned.map((r) => r.file)).toEqual(["/p/0/main.sb"]);
    expect(got.recent.map((r) => r.at)).toEqual([11, 10, 9, 8, 7, 6, 5, 4]);
    expect(forget(list, "/p/1/main.sb")).toHaveLength(11);
  });

  test("ignores what was saved badly", () => {
    expect(parseRecents("nonsense")).toEqual([]);
    expect(parseRecents('[{"file":"/a/b.sb","at":1,"pinned":false},{"file":2}]')).toEqual([at("/a/b.sb", 1)]);
    expect(parseRecents(null)).toEqual([]);
  });
});

test("says how long ago, and tells tiles apart", () => {
  const now = 100_000_000_000;
  expect([0, 5, 130, 3000, 90_000].map((m) => ago(now - m * 60_000, now))).toEqual([
    { unit: "now", count: 0 }, { unit: "minutes", count: 5 }, { unit: "hours", count: 2 }, { unit: "days", count: 2 }, { unit: "months", count: 2 },
  ]);
  expect(["invoice-reader", "incident-digest", "changelog"].map(initials)).toEqual(["IR", "ID", "CH"]);
});
