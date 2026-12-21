import { createEffect, createSignal, Match, Show, Switch, type Accessor } from "solid-js";
import { FlowCanvas } from "../../graph/FlowCanvas";
import { RunContext } from "../../graph/run-context";
import type { FlowSession } from "../../state/flow";
import { findStep } from "../../domain/plan";
import { pathsOf } from "../../domain/layout-file";
import { direction } from "../../state/orientation";
import type { RunSession } from "../../state/run";
import { AddPanel } from "../add/AddPanel";
import { AddMenu, type Choice } from "../add/AddMenu";
import { WrapMenu } from "../add/WrapMenu";
import { AddContext, isStepCard } from "../../graph/add-context";
import { ConnectMenu } from "../add/ConnectMenu";
import { createTies } from "./ties";
import { createRemoving } from "./removing";
import { createCardActions } from "./actions";
import { CardMenu } from "./CardMenu";
import { RemoveDialog } from "./RemoveDialog";
import { addAgent } from "../../domain/rewrite/declarations";
import { addInto, addStep } from "../../domain/rewrite/insert";
import { isSlot } from "../../domain/layout";
import { libraryOf } from "../../domain/library";
import { wrapSteps, type Wrapper } from "../../domain/rewrite/wrap";
import { NodePanel } from "../node/NodePanel";
import type { ExampleInfo } from "../../domain/examples";
import { EmptyState } from "./EmptyState";

/** What the start screen offers besides opening a file. */
export type StartProps = { last: string | null; examples: (ExampleInfo & { path: string })[]; onTour?: () => void };
import { Timeline } from "./Timeline";
import { FlowPicker } from "./FlowPicker";
import { Problem } from "./Problem";

/** The main area: whichever of empty, choosing, drawn or failed applies right now. */
export function FlowScreen(props: { session: FlowSession; run: RunSession; start: StartProps; goTo: Accessor<{ id: string } | null> }) {
  const { session } = props;
  // What the details panel shows: the card the person picked, else the call the run is at.
  // The pick is kept as the card's place in the flow, not its id: ids contain line numbers, which an edit moves.
  const [picked, setPicked] = createSignal<string | null>(null);
  const [closed, setClosed] = createSignal(false);
  const paths = () => {
    const o = session.result()?.outcome;
    return o?.ok ? pathsOf(o.plan) : new Map<string, string>();
  };
  const pickedId = (): string | null => {
    const path = picked();
    if (path === null) return null;
    for (const [id, p] of paths()) if (p === path) return id;
    return null;
  };
  const shown = () => (picked() !== null ? pickedId() : closed() ? null : props.run.state().active ?? props.run.state().lastActive);
  // Asked from outside (the command palette): show that card's details too.
  createEffect(() => props.goTo(), (request) => {
    if (request) select(request.id);
  });
  // Cards picked together (shift-click or right click) to be put inside a for-each, a loop or a decision.
  const [marks, setMarks] = createSignal<string[]>([]);
  const [menuAt, setMenuAt] = createSignal<{ x: number; y: number } | null>(null);
  const [wrapProblem, setWrapProblem] = createSignal<string | null>(null);
  const clearMarks = () => { setMarks([]); setMenuAt(null); setWrapProblem(null); };
  createEffect(() => marks(), (ids) => {
    for (const old of document.querySelectorAll("[data-marked]")) old.removeAttribute("data-marked");
    for (const id of ids) document.querySelector(`.solid-flow__node[data-id="${CSS.escape(id)}"]`)?.setAttribute("data-marked", "");
  });
  createEffect(() => session.arrange.editing(), (on) => { if (!on) clearMarks(); });
  // The "+" on an arrow opens a search for what to add on the way into the card the arrow leads to.
  // `before` is a card id (a "+" on an arrow) or a slot id (an empty branch or body: the step goes inside it).
  const [adding, setAdding] = createSignal<{ before: string; x: number; y: number } | null>(null);
  const library = () => (session.editing.ast() ? libraryOf(session.editing.ast() as never) : null);
  async function addHere(choice: Choice): Promise<void> {
    const spot = adding();
    const flow = editableFlow();
    if (!spot || !flow) return;
    setAdding(null);
    await session.editing.edit((text, ast) => {
      const agent = "newAgent" in choice ? choice.newAgent : null;
      const step = "step" in choice ? choice.step : { kind: "agent" as const, agent: agent! };
      const place = isSlot(spot.before) ? addInto(text, ast as never, flow, spot.before, step) : addStep(text, ast as never, flow, spot.before, step, "before");
      return [...(agent ? addAgent(text, ast as never, agent) : []), ...place];
    });
  }
  const isCard = (id: string) => id !== "start" && !id.startsWith("frame:");
  const mark = (id: string) => setMarks(marks().includes(id) ? marks().filter((m) => m !== id) : [...marks(), id]);
  async function wrap(wrapper: Wrapper): Promise<void> {
    const flow = editableFlow();
    if (!flow) return;
    const problem = await session.editing.edit((text, ast) => wrapSteps(text, ast as never, flow, marks(), wrapper));
    if (problem) setWrapProblem(problem);
    else clearMarks();
  }
  const ties = createTies(session, () => editableFlow());
  const removing = createRemoving(session, () => editableFlow(), ties.remove, () => { clearMarks(); setPicked(null); });
  const stepOf = (id: string) => { const o = session.result()?.outcome; return o?.ok ? findStep(o.plan, id) : null; };
  const [said, say] = createSignal<string | null>(null);
  const cards = createCardActions({
    session,
    flow: () => editableFlow(),
    current: () => (marks().length === 1 ? marks()[0]! : marks().length ? null : pickedId()),
    kindOf: (id) => stepOf(id)?.kind,
    open: (id) => select(id),
    remove: (ids) => void removing.remove(ids),
    wrap: (id, x, y) => { setMarks([id]); setWrapProblem(null); setMenuAt({ x, y }); },
    tidy: () => { const o = session.result()?.outcome; if (o?.ok) session.arrange.reset(o.plan, direction()); },
    say,
  });
  const select = (id: string | null, extend = false) => {
    // An empty place in a branch or body: clicking it (while editing) asks what to put there.
    if (id !== null && id.startsWith("draft:")) return;
    if (id !== null && isSlot(id)) {
      if (!session.arrange.editing()) return;
      const box = document.querySelector(`.solid-flow__node[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      void session.editing.ensureAst();
      return void setAdding({ before: id, x: (box?.right ?? 200) + 8, y: box?.top ?? 200 });
    }
    if (extend && id !== null && session.arrange.editing() && isCard(id)) return void mark(id);
    clearMarks();
    setPicked(id === null || id === "start" ? null : (paths().get(id) ?? null));
    setClosed(id === null);
  };
  const outcome = () => session.result()?.outcome;
  /** The name of the flow on screen, when it drew (the one new steps are added to). */
  const editableFlow = (): string | null => {
    const o = outcome();
    return o?.ok ? o.plan.flow : null;
  };
  const failedOutcome = () => {
    const o = outcome();
    return o && !o.ok ? o : null;
  };
  return (
    <Switch>
      <Match when={session.failure()}><Problem message={session.failure() ?? ""} /></Match>
      {/* Keyed on which flow is shown, not on its drawing: an edit updates the canvas in place (see graph/sync). */}
      <Match when={session.graph() && `${session.result()?.path}:${editableFlow()}`} keyed>
        {(_shownFlow) => <Show when={direction()} keyed>{(d) => (
          <RunContext value={props.run.state}>
            <AddContext value={{ enabled: () => session.arrange.editing(), removeDraft: ties.remove, act: (id, action) => void cards.act(id, action), menu: cards.open, open: (before, x, y) => { void session.editing.ensureAst(); setAdding({ before, x, y }); } }}>
            <FlowCanvas
              graph={session.graph()!}
              direction={d}
              onSelect={select}
              drafts={ties.drafts}
              onDraftMoved={ties.moved}
              onConnect={ties.connect}
              onRemove={(ids) => void removing.remove(ids)}
              onCardMenu={(id, x, y) => { if (!isCard(id)) return; if (marks().length > 1 && marks().includes(id)) { setWrapProblem(null); setMenuAt({ x, y }); } else if (isStepCard(id)) { clearMarks(); cards.open(id, x, y); } }}
              focus={props.goTo}
              spots={(() => { const o = outcome(); return o?.ok ? session.arrange.spotsById(o.plan, d) : {}; })()}
              arranging={session.arrange.editing}
              onArranged={(spots) => { const o = outcome(); if (o?.ok) session.arrange.place(o.plan, d, spots); }}
              resets={session.arrange.resets}
            />
            <Show when={session.arrange.editing() && editableFlow()}>
              <AddPanel session={session} flow={editableFlow()!} picked={pickedId} />
            </Show>
            <Show when={session.arrange.editing() && marks().length > 0}>
              <WrapMenu count={marks().length} at={menuAt()} problem={wrapProblem()} onWrap={(w) => void wrap(w)} onClear={clearMarks} />
            </Show>
            <Show when={adding()} keyed>
              {(spot) => <AddMenu at={spot} library={library()} onPick={(choice) => void addHere(choice)} onClose={() => setAdding(null)} />}
            </Show>
            <Show when={ties.pending()} keyed>
              {(p) => <ConnectMenu at={p.at} ways={p.ways} onChoose={ties.choose} onClose={ties.dismiss} />}
            </Show>
            <Show when={cards.menu()} keyed>
              {(at) => <CardMenu at={at} agent={stepOf(at.id)?.kind === "agent"} canPaste={cards.canPaste()} onChoose={(action) => void cards.act(at.id, action, at)} onClose={cards.close} />}
            </Show>
            <Show when={removing.asking()} keyed>
              {(a) => <RemoveDialog asking={a} onConfirm={removing.confirm} onCancel={removing.cancel} />}
            </Show>
            <Show when={!removing.asking() && (said() ?? removing.notice() ?? ties.notice())}>
              {(text) => <p class="flow-notice" role="status">{text()}</p>}
            </Show>
            <Timeline run={props.run} />
            <Show when={shown()} keyed>
              {(id) => (
                <NodePanel
                  id={id}
                  title={session.graph()?.nodes.find((n) => n.id === id)?.title ?? id}
                  step={(() => { const o = outcome(); return o?.ok ? findStep(o.plan, id) : null; })()}
                  run={props.run.state()}
                  session={session}
                  onClose={() => { setPicked(null); setClosed(true); }}
                />
              )}
            </Show>
          </AddContext>
          </RunContext>
        )}</Show>}
      </Match>
      <Match when={failedOutcome()?.flows.length}>
        <FlowPicker flows={failedOutcome()!.flows} onPick={(flow) => void session.pickFlow(flow)} />
      </Match>
      <Match when={failedOutcome()}><Problem message={failedOutcome()!.message} /></Match>
      <Match when={true}>
        <EmptyState
          onOpen={() => void session.open()}
          last={props.start.last}
          onOpenLast={() => void session.openPath(props.start.last!)}
          onTour={props.start.onTour}
          examples={props.start.examples}
          onOpenExample={(path) => void session.openPath(path)}
        />
      </Match>
    </Switch>
  );
}
