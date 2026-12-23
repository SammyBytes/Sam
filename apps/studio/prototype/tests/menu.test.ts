import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { SAMPLE, addProfile, ago, freeName, initials, matching, recent } from "../menu/projects";

const MENU = join(import.meta.dir, "../menu");

describe("a new project never lands on an existing one", () => {
  test("takes the next free number, whatever the case", () => {
    expect(freeName("demo", [])).toBe("demo");
    expect(freeName("demo", ["Demo"])).toBe("demo-2");
    expect(freeName("demo", ["demo", "demo-2", "demo-4"])).toBe("demo-3");
  });
});

describe("the list of projects", () => {
  test("recent ones are the latest, without the pinned ones", () => {
    const got = recent(SAMPLE, 3);
    expect(got.some((p) => p.pinned)).toBe(false);
    expect(got.map((p) => p.minutesAgo)).toEqual([...got.map((p) => p.minutesAgo)].sort((a, b) => a - b));
    expect(got).toHaveLength(3);
  });
  test("search looks at the name and the folder", () => {
    expect(matching(SAMPLE, "~/work").length).toBeGreaterThan(0);
    expect(matching(SAMPLE, "PR-REV").map((p) => p.name)).toEqual(["pr-review"]);
  });
  test("says when it was opened", () => {
    expect([0, 5, 130, 3000, 90000].map((m) => `${ago(m).count} ${ago(m).unit}`)).toEqual(["0 now", "5 minutes", "2 hours", "2 days", "2 months"]);
  });
});

describe("the tile of a project", () => {
  test("tells apart names that start alike", () => {
    expect(["invoice-reader", "incident-digest", "support-triage", "seo-audit", "changelog"].map(initials)).toEqual(["IR", "ID", "ST", "SA", "CH"]);
  });
});

describe("keys of a provider", () => {
  test("the first one needs no name and is kept", () => {
    expect(addProfile([], undefined)).toEqual([{ name: "Personal", saved: true }]);
  });
  test("a name that exists is refused, not overwritten", () => {
    expect(addProfile([{ name: "Work", saved: true }], " work ")).toBeNull();
    expect(addProfile([{ name: "Work", saved: true }], "Home")).toHaveLength(2);
  });
});

describe("the two languages", () => {
  const ids = (file: string) => [...readFileSync(join(MENU, "i18n", file), "utf8").matchAll(/^([a-z-]+) =/gm)].map((m) => m[1]!);
  test("say the same things", () => {
    expect(ids("es.ftl")).toEqual(ids("en.ftl"));
  });
  test("have every message the menu asks for by name", () => {
    const used = [...new Bun.Glob("*.{ts,tsx}").scanSync(MENU)].flatMap((f) => [...readFileSync(join(MENU, f), "utf8").matchAll(/\bt\("([a-z-]+)"/g)].map((m) => m[1]!));
    const known = new Set(ids("en.ftl"));
    expect(used.filter((id) => !known.has(id))).toEqual([]);
  });
});
