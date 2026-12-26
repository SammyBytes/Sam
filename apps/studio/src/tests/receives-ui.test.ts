// The "What it receives" section. There is no DOM here, so the components are read as text.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => (existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), "utf8") : "");
const section = () => read("features/inspector/agent/ReceivesSection.tsx");
const messages = (file: string) => new Set([...read(file).matchAll(/^([\w.-]+) =/gm)].map((m) => m[1]!));
const css = () => [...new Bun.Glob("**/*.css").scanSync(ROOT)].map(read).join("\n");

describe("the What it receives section", () => {
  test("sits with the instructions, in the task tab", () => {
    const task = read("features/inspector/agent/TaskSection.tsx");
    const at = ["<Editor", "<ReceivesSection"].map((tag) => task.indexOf(tag));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test("writes a value at the cursor, keeping the focus in the instructions", () => {
    expect(section()).toContain("props.add(");
    expect(section()).toContain("preventDefault");
  });

  test("toggles are real buttons that say whether they are pressed", () => {
    expect(section()).toContain("<button");
    expect(section()).toContain('type="button"');
    expect(section()).toContain("aria-pressed");
    expect(section()).not.toContain('role="button"');
  });

  test("renders and calls core", () => {
    for (const call of ["receives(", "toggleAll(", "unchoose("]) expect(section()).toContain(call);
    expect(section()).not.toContain("dataFor(");
    expect(section()).not.toMatch(/\.prompt\.(includes|replace|split)/);
  });

  test("changes the prompt with no tag, so each press is one undo", () => {
    expect(section()).toMatch(/set\(\{\s*prompt\b/);
    expect(section()).not.toMatch(/,\s*"prompt"\)/);
  });

  test("offers everything only for two or more properties", () => {
    expect(section()).toMatch(/length\s*(>\s*1|>=\s*2)/);
  });

  test("has one warning, shown when nothing is used", () => {
    expect(section()).toContain("unused");
    expect(section().match(/help--warn/g)).toHaveLength(1);
  });

  test("says its words in both languages", () => {
    const used = [...new Set([...section().matchAll(/\btr\("([\w.-]+)"/g)].map((m) => m[1]!))];
    // title, only referenced data, connect a step, everything, what it will get, warning, its button
    expect(used.length).toBeGreaterThanOrEqual(6);
    for (const file of ["i18n/en.ftl", "i18n/es.ftl"]) expect(used.filter((id) => !messages(file).has(id))).toEqual([]);
  });

  test("is styled within the bench", () => {
    expect(css()).toMatch(/\.bench \.receives/);
  });
});

describe("the old note about missing data", () => {
  test("is gone from the task section, both languages and the coach styles", () => {
    for (const file of ["features/inspector/agent/TaskSection.tsx", "i18n/en.ftl", "i18n/es.ftl"]) expect(read(file)).not.toContain("no-data-in-prompt");
    expect(read("styles/coach.css")).not.toContain(".does .help--warn");
  });
});
