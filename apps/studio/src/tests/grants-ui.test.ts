// What the inspector and the closed card show about grants. There is no DOM here, so the components are read as text.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8");
const grantsSection = () => read("features/inspector/agent/GrantsSection.tsx");
const rights = () => read("features/inspector/agent/RightsSection.tsx");
const section = () => rights() + grantsSection();
const messages = (file: string) => new Set([...read(file).matchAll(/^([\w.-]+) =/gm)].map((m) => m[1]!));

describe("the inspector", () => {
  test("shows the grants with what the card may do", () => {
    expect(rights()).toContain("<Permission");
  });

  test("offers switches by edition and provider, commands only when it may change files", () => {
    for (const part of ["edition", ".local", "canWrite", "disabled", "commands", "web"]) expect(rights()).toContain(part);
  });

  test("says its words and explanations in both languages", () => {
    const english = messages("i18n/en.ftl");
    const asked = [...new Set([...section().matchAll(/"([a-z]+(?:-[a-z0-9]+)+)"/g)].map((m) => m[1]!).filter((id) => english.has(id)))];
    // two switches, why commands are unavailable, agents online, flows without an edition
    expect(asked.length).toBeGreaterThanOrEqual(5);
    const spanish = messages("i18n/es.ftl");
    expect(asked.filter((id) => !spanish.has(id))).toEqual([]);
  });

  test("choosing only proposes turns commands off", () => {
    expect(rights()).toMatch(/\{\s*writes: "",\s*commands: false\s*\}/);
  });
});

describe("a closed card", () => {
  test("shows its effective grants, not the stored switches", () => {
    expect(read("features/canvas/Card.tsx")).toContain("grantsOf(");
  });
});
