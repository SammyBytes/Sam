// The tutorial's pieces exist in both languages, and the menu offers it where a new person looks.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");

test("every lesson has a title and a text in both languages", () => {
  const ids = [...read("features/guide/lessons.ts").matchAll(/\{ id: "([a-z]+)"/g)].map((m) => m[1]!);
  expect(ids).toEqual(["add", "join", "prompt", "data", "run", "end"]);
  for (const lang of ["en", "es"]) {
    const text = read(`i18n/${lang}.ftl`);
    for (const id of ids) {
      expect(text).toContain(`\ncoach-${id}-title = `);
      expect(text).toContain(`\ncoach-${id} = `);
    }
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
