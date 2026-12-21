import { expect, test } from "bun:test";
import { LESSONS, SHORTCUTS, TOUR } from "./guide";
import { showShortcut } from "./commands";

test("every step has a title and words, and ids are unique", () => {
  expect(new Set(TOUR.map((s) => s.id)).size).toBe(TOUR.length);
  for (const step of TOUR) {
    expect(step.title.length).toBeGreaterThan(3);
    expect(step.body.length).toBeGreaterThan(20);
  }
});

test("the tour starts with a message in the middle and gets a flow on screen first", () => {
  expect(TOUR[0]!.target).toBeUndefined();
  expect(TOUR[0]!.before).toBe("flow");
});

test("what a step shows is prepared before it: a helper is picked only after editing is on", () => {
  const order = TOUR.flatMap((s) => (s.before ? [s.before] : []));
  expect(order.indexOf("edit")).toBeLessThan(order.indexOf("agent"));
});

test("plain words: no jargon a newcomer would not know", () => {
  const text = [...TOUR.map((s) => `${s.title} ${s.body}`), ...LESSONS.map((l) => `${l.title} ${l.text}`)].join(" ").toLowerCase();
  for (const word of ["ast", "span", "inspect", "sidecar", "runner", "provider"]) expect(text.split(/\W+/)).not.toContain(word);
});

test("shortcuts read like keys", () => {
  expect(SHORTCUTS.map((s) => showShortcut(s.keys, false))).toContain("Ctrl K");
});
