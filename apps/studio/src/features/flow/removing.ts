import { createSignal } from "solid-js";
import { describeRemoval, planRemoval } from "../../domain/rewrite/remove";
import type { FlowSession } from "../../state/flow";

const DRAFT = "draft:";

/** What the person is asked before removing: how much goes. */
export type Asking = { ids: string[]; steps: number; inside: number; used: number; returnsNow: string[]; returnsDropped: number };

/**
 * Removing what is selected on the canvas. New steps (not in the file) just go; steps of the flow are removed from the
 * file in one change (one undo), asking first when it is more than one step or something would be lost. Run stays.
 */
export function createRemoving(session: FlowSession, flow: () => string | null, dropDraft: (id: string) => void, done: () => void) {
  const [asking, setAsking] = createSignal<Asking | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);

  async function apply(ids: string[]): Promise<void> {
    const name = flow();
    setAsking(null);
    if (!name) return;
    const problem = await session.editing.edit((text, ast) => planRemoval(text, ast as never, name, ids).edits);
    setNotice(problem);
    if (!problem) done();
  }

  return {
    asking,
    notice,
    cancel: () => setAsking(null),
    confirm: () => { const a = asking(); if (a) void apply(a.ids); },
    async remove(selected: string[]): Promise<void> {
      const name = flow();
      if (!name || !session.arrange.editing()) return;
      setNotice(null);
      for (const id of selected) if (id.startsWith(DRAFT)) dropDraft(id);
      // Only steps of the flow: not Run, not the empty places of branches, not the frames around loops.
      const ids = selected.filter((id) => id !== "start" && /^[^:#]+:\d+:\d+$/.test(id));
      if (ids.length === 0) return;
      await session.editing.ensureAst();
      const ast = session.editing.ast();
      if (!ast) return;
      try {
        const losses = ids.map((id) => describeRemoval(session.source(), ast as never, name, id));
        const inside = losses.reduce((n, l) => n + l.inside, 0);
        const after = planRemoval(session.source(), ast as never, name, ids);
        // Mentions in a `return` are taken care of, so they are told apart from the ones that will stop working.
        const used = Math.max(0, losses.reduce((n, l) => n + l.uses, 0) - after.returnMentions);
        if (ids.length === 1 && inside === 0 && used === 0 && after.returnMentions === 0) await apply(ids);
        else setAsking({ ids, steps: ids.length, inside, used, returnsNow: after.returnsNow, returnsDropped: after.returnsDropped });
      } catch (error) {
        setNotice(error instanceof Error ? error.message : String(error));
      }
    },
  };
}
