import { describe, expect, test } from "bun:test";
import { SAMPLE, addProfile, ago, freeName, initials, matching, recent } from "../menu/projects";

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
    expect([ago(0), ago(5), ago(130), ago(3000), ago(90000)]).toEqual(["just now", "5 min ago", "2 h ago", "2 d ago", "2 mo ago"]);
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
