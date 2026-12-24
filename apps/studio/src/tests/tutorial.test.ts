// The tutorial's pieces exist in both languages, and the menu offers it where a new person looks.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");

test("every beat has a title in both languages", () => {
  const beats = [...read("features/guide/lessons.ts").match(/BEATS = \[([^\]]+)\]/)![1]!.matchAll(/"([a-z]+)"/g)].map((m) => m[1]!);
  expect(beats).toEqual(["add", "join", "job", "data", "rehearse", "real", "free"]);
  for (const lang of ["en", "es"]) {
    const text = read(`i18n/${lang}.ftl`);
    for (const id of [...beats, "end"]) expect(text).toContain(`\ncoach-${id}-title = `);
  }
});

test("the marked parts are still on screen under those names", () => {
  expect(read("features/canvas/Outputs.tsx")).toContain("port--out");
  expect(read("features/inspector/agent/TaskSection.tsx")).toContain('class="does"');
  expect(read("features/topbar/TopBar.tsx")).toContain("top__run");
});

test("Home and Help offer the tutorial", () => {
  expect(read("menu/pages.tsx").match(/<Tutorial \/>/g)).toHaveLength(2);
});

test("each lesson answers only to what it asks for", async () => {
  const { allows } = await import("../features/guide/lock");
  // an element that is inside whatever the given classes name
  const at = (...inside: string[]) => ({ matches: (s: string) => inside.some((c) => s.split(", ").includes(c)), closest: (s: string) => (inside.some((c) => s.split(", ").includes(c)) ? {} : null) }) as unknown as Element;
  expect(allows("join", "pointerdown", at(".card[data-agent]"))).toBe(false);
  expect(allows("join", "pointerdown", at('.out[data-from="start"]'))).toBe(true);
  expect(allows("join", "dblclick", at(".canvas"))).toBe(false);
  expect(allows("add", "dblclick", at(".canvas"))).toBe(true);
  expect(allows("job", "pointerdown", at(".card[data-agent]"))).toBe(true);
  expect(allows("job", "contextmenu", at(".card[data-agent]"))).toBe(false);
  expect(allows("rehearse", "pointerdown", at(".coach"))).toBe(true);
  expect(allows("free", "contextmenu", at(".card[data-agent]"))).toBe(true);
});

test("every beat of lesson 2 has a title and a text in both languages", () => {
  const beats = [...read("features/guide/shape.ts").match(/SHAPE_BEATS = \[([^\]]+)\]/)![1]!.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!);
  expect(beats).toEqual(["s-fields", "s-decide", "s-detail", "s-use", "s-try"]);
  for (const lang of ["en", "es"]) {
    const text = read(`i18n/${lang}.ftl`);
    for (const id of [...beats, "s-end"]) for (const key of [`coach-${id}-title`, `coach-${id}`]) expect(text).toContain(`\n${key} = `);
  }
});

test("lessons 3 to 5 have their texts in both languages, and the Learn page lists all five", () => {
  const beats = [...read("features/guide/chapters.ts").matchAll(/(?:id: |addBeat\(|tryBeat\()"([ret]-[a-z]+)"/g)].map((m) => m[1]!);
  expect(beats.sort()).toEqual(["e-add", "e-list", "e-look", "e-try", "r-add", "r-pick", "r-try", "t-add", "t-judge", "t-rounds", "t-try"]);
  for (const lang of ["en", "es"]) {
    const text = read(`i18n/${lang}.ftl`);
    for (const id of [...beats, "r-end", "e-end", "t-end"]) for (const key of [`coach-${id}-title`, `coach-${id}`]) expect(text).toContain(`\n${key} = `);
    for (const id of beats.filter((b) => b.endsWith("-try"))) expect(text).toContain(`\ncoach-${id}-done = `);
    for (const n of [1, 2, 3, 4, 5]) expect(read(`menu/i18n/${lang}.ftl`)).toContain(`\nlesson-${n} = `);
  }
});
