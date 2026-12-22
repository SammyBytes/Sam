import { createSignal } from "solid-js";
import { isSlot } from "../../domain/layout";
import type { Draft } from "../../domain/layout-file";
import { findStep } from "../../domain/plan";
import { addInto, addStep } from "../../domain/rewrite/insert";
import type { FlowSession } from "../../state/flow";
import { direction } from "../../state/orientation";

const DRAFT = "draft:";

export type Pending = { draft: Draft; at: { x: number; y: number }; ways: { label: string; slot: string | null }[]; card: string };

/**
 * Steps put on the canvas, and connecting them to the flow: dragging from a card's end to a new step (or the other way
 * round) writes the step into the file next to that card, where the new step was. Tying to a decision, loop or for-each
 * asks which side first.
 */
export function createTies(session: FlowSession, flow: () => string | null) {
  const [notice, setNotice] = createSignal<string | null>(null);
  const [pending, setPending] = createSignal<Pending | null>(null);
  /** Where the pointer was last released: a menu about a connection opens there. */
  let pointer = { x: 0, y: 0 };
  window.addEventListener("pointerup", (event) => { pointer = { x: event.clientX, y: event.clientY }; }, { capture: true });

  const drafts = (): Draft[] => {
    const name = flow();
    return name ? session.arrange.drafts(name) : [];
  };

  async function connect(draft: Draft, how: { after: string } | { before: string } | { into: string } | { end: true }): Promise<void> {
    const name = flow();
    if (!name) return;
    setNotice(null);
    session.arrange.expect(direction(), { x: draft.x, y: draft.y });
    const problem = await session.editing.edit((text, ast) =>
      "end" in how ? addStep(text, ast as never, name, null, draft.step)
      : "after" in how ? addStep(text, ast as never, name, how.after, draft.step, "after")
      : "before" in how ? addStep(text, ast as never, name, how.before, draft.step, "before")
      : addInto(text, ast as never, name, how.into, draft.step));
    session.arrange.expect(direction(), null);
    if (problem) setNotice(problem);
    else session.arrange.removeDraft(name, draft.id);
  }

  return {
    drafts,
    notice,
    pending,
    dismiss: () => setPending(null),
    moved: (id: string, spot: { x: number; y: number }) => { const name = flow(); if (name) session.arrange.moveDraft(name, id, spot); },
    remove: (id: string) => { const name = flow(); if (name) session.arrange.removeDraft(name, id.startsWith(DRAFT) ? id.slice(DRAFT.length) : id); },
    /** The ends of two cards were joined: `from` leads to `to`. One of them is a new step. */
    connect(from: string, to: string, out?: "then" | "else"): void {
      const draft = drafts().find((d) => `${DRAFT}${d.id}` === (from.startsWith(DRAFT) ? from : to));
      if (!draft) return;
      void session.editing.ensureAst();
      // From a decision's true or false output there is nothing to ask.
      if (out) return void connect(draft, { into: `${from}#${out}` });
      if (to.startsWith(DRAFT)) {
        // A card leads to the new step: it goes after that card, or inside it when the card is a decision, loop or for-each.
        const result = session.result()?.outcome;
        const step = result?.ok && !isSlot(from) ? findStep(result.plan, from) : null;
        if (isSlot(from)) return void connect(draft, { into: from });
        if (step?.kind === "branch") { setPending({ draft, at: pointer, card: from, ways: [{ label: "When it is true", slot: `${from}#then` }, { label: "Otherwise", slot: `${from}#else` }, { label: "After the decision", slot: null }] }); return; }
        if (step?.kind === "loop" || step?.kind === "for") { setPending({ draft, at: pointer, card: from, ways: [{ label: step.kind === "for" ? "For each item" : "Each round", slot: `${from}#body` }, { label: "After it", slot: null }] }); return; }
        if (from === "start") {
          // The Run card leads to the first step: the new step goes in front of it (or is the only step).
          const first = result?.ok ? result.plan.steps[0]?.id : undefined;
          return void connect(draft, first ? { before: first } : { end: true });
        }
        return void connect(draft, { after: from });
      }
      // The new step leads to a card: it goes right before it.
      if (to === "start") return void setNotice("Nothing can come before the Run card.");
      void connect(draft, isSlot(to) ? { into: to } : { before: to });
    },
    /** The choice made in the menu after connecting to a decision, loop or for-each. */
    choose(slot: string | null): void {
      const p = pending();
      setPending(null);
      if (p) void connect(p.draft, slot ? { into: slot } : { after: p.card });
    },
  };
}
