import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { type Addable, addableGroups } from "../../domain/addable";
import { libraryOf } from "../../domain/library";
import { addStep, type NewStep } from "../../domain/rewrite/insert";
import type { FlowSession } from "../../state/flow";
import { addAgent } from "../../domain/rewrite/declarations";
import { flowPointAt } from "../../graph/screen";
import { CARD } from "../../graph/metrics";
import { Button, Field, Panel } from "../../ui";
import "./add.css";

type Item = Addable;

/** How far the pointer must move before a press becomes a drag (below it, it is a click). */
const DRAG_FROM = 4;

/** The card under a point, if any: a real card, not a frame or the start. */
function cardAt(x: number, y: number): { over: boolean; id: string | null } {
  const element = document.elementFromPoint(x, y);
  if (!element?.closest(".solid-flow")) return { over: false, id: null };
  const id = element.closest("[data-id]")?.getAttribute("data-id") ?? null;
  return { over: true, id: id && id !== "start" && !id.startsWith("frame:") ? id : null };
}

/**
 * The steps that can be added to the open flow. Drag one onto the canvas: dropped on a card it goes right after it,
 * dropped on empty space it goes at the end. Clicking one adds it after the card that is picked (or at the end).
 */
export function AddPanel(props: { session: FlowSession; flow: string; picked: () => string | null }) {
  const { session } = props;
  // The file's structure is read once editing starts; opening a flow with editing already on needs it too.
  createEffect(() => props.flow, () => void session.editing.ensureAst());
  const [message, setMessage] = createSignal<string | null>(null);
  const [drag, setDrag] = createSignal<{ label: string; x: number; y: number; over: boolean } | null>(null);
  const library = createMemo(() => (session.editing.ast() ? libraryOf(session.editing.ast() as never) : null));
  const groups = createMemo(() => addableGroups(library()));
  const [name, setName] = createSignal("");
  /** Declares an agent with the name the person typed and puts a call to it in the flow. */
  async function createAgent(): Promise<void> {
    const agent = name().trim();
    if (!agent) return void setMessage("Give the agent a name first.");
    setMessage(null);
    // The agent is declared in the file; the step that calls it is put on the canvas, not connected yet, to be connected where it belongs.
    const problem = await session.editing.edit((text, ast) => addAgent(text, ast as never, agent));
    if (problem) setMessage(problem);
    else { floatAt(null, { kind: "agent", agent }); setName(""); }
  }

  /**
   * Puts a step on the canvas, not connected yet: where it was dropped, or (no point) in the middle of what is on screen,
   * moved along until it does not sit on top of another card.
   */
  function floatAt(point: { x: number; y: number } | null, step: NewStep): void {
    const pane = document.querySelector(".solid-flow")?.getBoundingClientRect();
    let at = point;
    if (!at && pane) {
      const cards = [...document.querySelectorAll(".solid-flow__node")].map((n) => n.getBoundingClientRect());
      const size = cards[0]?.width ?? 0;
      let x = pane.left + pane.width / 2;
      let y = pane.top + pane.height / 2;
      for (let tries = 0; tries < 40 && cards.some((r) => Math.abs(r.left + r.width / 2 - x) < (r.width + size) / 2 && Math.abs(r.top + r.height / 2 - y) < (r.height + size) / 2); tries++) {
        x += size * 0.6;
        if (x > pane.right - size) { x = pane.left + pane.width / 2; y += size * 0.6; }
      }
      at = flowPointAt(x, y);
    }
    const spot = at ?? { x: 0, y: 0 };
    session.arrange.addDraft(props.flow, step, { x: spot.x - CARD / 2, y: spot.y - CARD / 2 });
  }

  async function add(step: NewStep, afterId: string | null): Promise<void> {
    setMessage(null);
    const problem = await session.editing.edit((text, ast) => addStep(text, ast as never, props.flow, afterId, step));
    if (problem) setMessage(problem);
  }

  function press(event: PointerEvent, item: Item): void {
    if (event.button !== 0) return;
    const from = { x: event.clientX, y: event.clientY };
    let dragging = false;
    let marked: Element | null = null;
    const mark = (target: Element | null) => {
      if (marked === target) return;
      marked?.removeAttribute("data-drop-target");
      target?.setAttribute("data-drop-target", "");
      marked = target;
    };
    const move = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAG_FROM) return;
      dragging = true;
      const at = cardAt(e.clientX, e.clientY);
      mark(at.id ? document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-id]") ?? null : null);
      setDrag({ label: item.label, x: e.clientX, y: e.clientY, over: at.over });
    };
    const end = (e: PointerEvent, cancelled: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
      mark(null);
      setDrag(null);
      if (cancelled) return;
      if (!dragging) return void floatAt(null, item.step);
      const at = cardAt(e.clientX, e.clientY);
      if (!at.over) return;
      if (at.id) void add(item.step, at.id);
      else floatAt(flowPointAt(e.clientX, e.clientY), item.step);
    };
    const up = (e: PointerEvent) => end(e, false);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(new PointerEvent("pointerup"), true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    onCleanup(() => end(new PointerEvent("pointerup"), true));
  }

  return (
    <aside class="add" aria-label="Add a step" data-tour="add">
      <Panel title="Add a step">
        <p class="add__hint">Drag a step onto empty space to leave it there, then drag from the end of a card to the end of that step to connect them. Dropped on a card, it goes right after it. Clicking a step puts it in the middle of the screen.</p>
        <Show when={message()}><p class="add__problem" role="alert">{message()}</p></Show>
        <section class="add__group add__create">
          <h3 class="add__title">New agent</h3>
          <Field id="add-agent-name" label="Name" hideLabel placeholder="Name, like Reviewer" value={name()} onInput={setName} onChange={setName} hint="An AI that does one job. Choose where it runs after adding it." />
          <Button size="sm" variant="secondary" icon="plus" onClick={() => void createAgent()}>Add agent</Button>
        </section>
        <For each={groups()}>
          {(group) => (
            <section class="add__group">
              <h3 class="add__title">{group.title}</h3>
              <ul class="add__list">
                <For each={group.items}>
                  {(item) => (
                    <li>
                      <button type="button" class="add__item" onPointerDown={(e) => press(e, item)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); floatAt(null, item.step); } }}>
                        <span class="add__label">{item.label}</span>
                        <span class="add__note">{item.hint}</span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </section>
          )}
        </For>
      </Panel>
      <Show when={drag()}>{(d) => <div class="add__ghost" data-over={d().over} style={{ left: `${d().x}px`, top: `${d().y}px` }}>{d().label}</div>}</Show>
    </aside>
  );
}
