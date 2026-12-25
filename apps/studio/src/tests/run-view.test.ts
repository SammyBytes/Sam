// How a finished run is shown: the answers formatted, and the cards that ran without saying so.
import { describe, expect, test } from "bun:test";
import { insert } from "../core/compose";
import { blocks } from "../core/markdown";
import { passed } from "../core/passed";
import { emptyFlow } from "../core/presets";
import { setLanguage } from "../menu/i18n";

setLanguage("es");

describe("an answer", () => {
  test("lists, bold and code are told apart", () => {
    expect(blocks("**Listo**: usa `csv`\n\n- uno\n• dos\n1. tres")).toEqual([
      { kind: "text", spans: [{ style: "strong", text: "Listo" }, { style: "plain", text: ": usa " }, { style: "code", text: "csv" }] },
      { kind: "list", ordered: false, items: [[{ style: "plain", text: "uno" }], [{ style: "plain", text: "dos" }]] },
      { kind: "list", ordered: true, items: [[{ style: "plain", text: "tres" }]] },
    ]);
  });

  test("markup, links and an unclosed fence stay as text", () => {
    expect(blocks("<img src=x> [a](http://b)")).toEqual([{ kind: "text", spans: [{ style: "plain", text: "<img src=x> [a](http://b)" }] }]);
    expect(blocks("```\n**no**")).toEqual([{ kind: "code", text: "**no**" }]);
  });
});

describe("the cards a real run went through", () => {
  // Review → decide: yes → end; no → fix → for each (ask) → end
  const review = insert(emptyFlow(), "review", { x: 0, y: 0 }, { id: "start", out: "next" });
  const decide = insert(review.flow, "if", { x: 1, y: 0 }, { id: review.id, out: "next" });
  const early = insert(decide.flow, "end", { x: 2, y: 0 }, { id: decide.id, out: "yes" });
  const fix = insert(early.flow, "summary", { x: 2, y: 1 }, { id: decide.id, out: "no" });
  const each = insert(fix.flow, "each", { x: 3, y: 1 }, { id: fix.id, out: "next" });
  const ask = insert(each.flow, "approve", { x: 4, y: 1 }, { id: each.id, out: "body" });
  const late = insert(ask.flow, "end", { x: 4, y: 2 }, { id: each.id, out: "next" });
  const went = (ran: string[], finished = true) => passed(late.flow, new Set(ran), finished).steps;

  test("the decision, the loop and the end after it, not the way not taken", () => {
    const steps = went([review.id, fix.id, ask.id]);

    expect(steps).toEqual(expect.arrayContaining([decide.id, each.id, late.id]));
    expect(steps).not.toContain(early.id);
  });

  test("the silent way, when the other said nothing", () => {
    expect(went([review.id])).toContain(early.id);
  });

  test("a run that stopped goes no further than what it showed", () => {
    const steps = went([review.id, fix.id, ask.id], false);

    expect(steps).toContain(each.id);
    expect(steps).not.toContain(late.id);
  });
});
