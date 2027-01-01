// The tutorial's pieces exist in both languages, and the menu offers it where a new person looks.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");

test("the marked parts are still on screen under those names", () => {
  expect(read("features/canvas/Outputs.tsx")).toContain("port--out");
  expect(read("features/topbar/TopBar.tsx")).toContain("top__run");
  for (const [file, part] of [["TaskSection", "does"], ["RightsSection", "may"], ["WhoSection", "who"], ["AnswerSection", "answers-to"], ["LimitSection", "limit"], ["AdvancedSection", "more"]] as const) {
    expect(read(`features/inspector/agent/${file}.tsx`)).toContain(`class="${part}"`);
  }
});

test("Home and Help offer the tutorial", () => {
  expect(read("menu/pages.tsx").match(/<Tutorial \/>/g)).toHaveLength(2);
});

test("a step answers only to what it asks for", async () => {
  const { allows } = await import("../features/guide/lock");
  // an element that is inside whatever the given classes name
  const named = (s: string, inside: string[]) => inside.some((c) => s.split(", ").includes(c));
  const at = (...inside: string[]) => ({ matches: (s: string) => named(s, inside), closest: (s: string) => (named(s, inside) ? {} : null) }) as unknown as Element;
  const join = { open: '.out[data-from="start"]' };
  expect(allows(join, "pointerdown", at(".card"))).toBe(false);
  expect(allows(join, "pointerdown", at('.out[data-from="start"]'))).toBe(true);
  expect(allows(join, "dblclick", at(".canvas"))).toBe(false);
  expect(allows({ ...join, board: true }, "dblclick", at(".canvas"))).toBe(true);
  expect(allows(join, "contextmenu", at('.out[data-from="start"]'))).toBe(false);
  expect(allows(join, "pointerdown", at(".coach"))).toBe(true);
});

test("every step of the course says what it is for, when and what to do, in both languages", () => {
  const source = read("features/guide/course.ts");
  const lessons = ["nodes", "does", "hands", "limits", "paths", "loops", "ending"].map((name) => {
    const body = source.slice(source.indexOf(`const ${name}: CourseStep[]`)).split("\n];")[0]!;
    return [...body.matchAll(/(?:^  (?:section|adds|tries)\(|^    id: |^    \.\.\.adds\()"([a-z]+)"/gm)].map((m) => m[1]!);
  });
  expect(lessons.map((l) => l.length)).toEqual([4, 4, 4, 4, 4, 6, 5]);
  for (const lang of ["en", "es"]) {
    const text = read(`i18n/${lang}.ftl`), menu = read(`menu/i18n/${lang}.ftl`);
    lessons.forEach((steps, i) => {
      const n = i + 1;
      for (const id of steps) for (const part of ["title", "for", "when", "do"]) expect(text).toContain(`\nl${n}-${id}-${part} = `);
      for (const key of [`lesson-name-${n}`, `l${n}-end`, `l${n}-end-title`]) expect(text).toContain(`\n${key} = `);
      expect(menu).toContain(`\nlesson-${n} = `);
    });
  }
});
