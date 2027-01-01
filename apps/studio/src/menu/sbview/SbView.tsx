// A hand-written `.sb`, drawn to be read, run and edited: it is followed as it changes on disk, and written only when
// a person saves a change. Group names, folds, places and arrow sides are about the drawing and stay on this computer.
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { SHAPES, layout, type Cards, type Point, type Way, type Wire } from "../../core/sbview/layout";
import { worst, type State } from "../../core/sbview/live";
import { fits, shift } from "../../core/sbview/move";
import { besides, next, path } from "../../core/sbview/path";
import { insert, target, targetId, type Added, type Name } from "../../core/sbview/edit";
import { fromText, messageAt, toText } from "../../core/sbview/message";
import { connectionOf, destinations } from "../../core/sbview/connect";
import { folderOf } from "../../core/projectVars";
import { granted, rightsOf } from "../../core/sbview/rights";
import { said as shaped, shapeOf } from "../../core/sbview/shape";
import { sheetFor, type Ran, type Sheet } from "../../core/sbview/sheet";
import { PROVIDERS } from "../../core/providers";
import { route } from "../../core/sbview/route";
import { toView, type Item, type SbView as View, type Step } from "../../core/sbview/translate";
import { backend } from "../backend";
import { t } from "../i18n";
import { openSb } from "../state";
import { AddStep } from "./AddStep";
import { Changes } from "./Changes";
import { editing as editingOf } from "./editing";
import { cardsChoice, choicesFor, wayChoice } from "./choices";
import { Finder } from "./Finder";
import { GroupFrame, titled } from "./frames";
import { GroupIndex } from "./Index";
import { named } from "./marks";
import { Minimap } from "./Minimap";
import { RunBar, lasted, money } from "./RunBar";
import { RunDialog } from "./RunDialog";
import { runOf } from "./runs";
import { Sides } from "./Sides";
import { GroupNode, StepNode } from "./StepNode";
import { StepSheet } from "./StepSheet";
import "./sbview.css";

const allSteps = (items: Item[]): Step[] => items.flatMap((i) => (i.type === "step" ? [i] : allSteps(i.type === "loop" ? i.body : [...i.yes, ...i.no])));

/** How often the file is looked at again. */
const EVERY = 1500;

/** A wire with round corners. */
function rounded(points: Point[], radius = 12): string {
  const toward = ([x, y]: Point, [tx, ty]: Point): Point => {
    const long = Math.hypot(tx - x, ty - y) || 1;
    const k = Math.min(radius, long / 2) / long;
    return [x + (tx - x) * k, y + (ty - y) * k];
  };
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length - 1; i++) d += ` L${toward(points[i]!, points[i - 1]!).join(" ")} Q${points[i]!.join(" ")} ${toward(points[i]!, points[i + 1]!).join(" ")}`;
  return `${d} L${points.at(-1)!.join(" ")}`;
}

export function SbView(props: { file: string }) {
  const [view, setView] = createSignal<View | null>(null);
  const [problem, setProblem] = createSignal("");
  const [name, setName] = createSignal("");
  const [picked, setPicked] = createSignal<string | null>(null);
  /** The arrow being turned, as `from>to`. */
  const [arrow, setArrow] = createSignal<string | null>(null);
  const kept = choicesFor(props.file);
  const { cards, draw } = cardsChoice();
  const { way, turnTo } = wayChoice();
  const [camera, setCamera] = createSignal({ x: 24, y: 24, z: 1 });
  let board: HTMLDivElement | undefined;
  let seen: string | null = null;
  const [finding, setFinding] = createSignal(false);
  const [indexing, setIndexing] = createSignal(false);
  const [size, setSize] = createSignal({ w: 0, h: 0 });
  const [asking, setAsking] = createSignal(false);
  const running = runOf(props.file);

  const [seeing, setSeeing] = createSignal(false);
  const edits = editingOf(props.file, () => look(props.file));
  const flow = createMemo(() => view()?.flows.find((f) => f.name === name()) ?? view()?.flows.find((f) => f.name === "main") ?? view()?.flows[0]);
  const laid = createMemo(() => (flow() ? layout(flow()!.items, way(), SHAPES[cards()], new Set(kept.choices().folded), Math.max(900, (board?.clientWidth ?? 1400) - 160)) : null));
  /** Steps taken by hand are kept apart for each way of drawing. */
  const as = () => `${cards()}-${way()}` as const;
  const drawing = createMemo(() => (laid() ? shift(laid()!, kept.choices().moved[as()] ?? {}) : null));
  const anyMoved = () => Object.keys(kept.choices().moved[as()] ?? {}).length > 0;

  const steps = createMemo(() => new Map((drawing()?.nodes ?? []).map((n) => [n.step.key, n])));
  const wireKey = (w: Wire) => (w.from && w.to ? `${w.from}>${w.to}` : "");
  /** The arrows, with the ones the person turned taken round by their sides. */
  const wires = createMemo(() => (drawing()?.wires ?? []).map((w) => {
    // the arcs of a circle stay as they are
    const key = w.curve ? "" : wireKey(w);
    const sides = key ? kept.choices().sides[key] : undefined;
    const points = sides && route(drawing()!.shape, drawing()!.nodes, { node: steps().get(w.from!)!, side: sides[0] }, { node: steps().get(w.to!)!, side: sides[1] });
    return { key, from: w.from, to: w.to, curve: w.curve && !points, points: points || w.points };
  }));
  const step = (key: string | undefined) => (key ? steps().get(key)?.step : undefined);
  const chosen = createMemo(() => step(picked() ?? undefined));
  /** The way through the picked step: the rest steps back. */
  const lit = createMemo(() => (picked() && laid() && steps().has(picked()!) ? path(laid()!.wires, picked()!) : null));
  const dim = (key: string) => (lit() ? !lit()!.steps.has(key) : false);
  /** The flow as if nothing were folded: every step and group it has. */
  const whole = createMemo(() => (flow() ? layout(flow()!.items, way(), SHAPES[cards()]) : null));
  /** The run shown is the one of the flow on screen. */
  const run = createMemo(() => (running.run()?.flow === flow()?.name ? running.run() : null));
  const stateOf = (key: string): State | undefined => {
    const said = run()?.live.steps;
    if (!said) return undefined;
    // a folded group says the worst of what is inside it
    const group = whole()?.frames.find((f) => f.id === key);
    return group ? worst(group.keys.map((k) => said[k]?.state)) : said[key]?.state;
  };
  /** How much of the board the step's panel covers. */
  const PANEL = 468;
  const pick = (s: Step | null) => {
    setPicked(s?.key ?? null);
    setArrow(null);
    // a step the panel would cover is brought out from under it
    const n = s && steps().get(s.key);
    if (!n || !board) return;
    const c = camera();
    const over = (n.x + drawing()!.shape.w) * c.z + c.x - (board.clientWidth - PANEL);
    if (over > 0) setCamera({ ...c, x: c.x - over });
  };
  /** Nothing is changed over a file that does not read, or while it runs. */
  const editable = () => !problem() && running.run()?.until !== null;
  /** What the picked step can change. `view` is read so it follows the file. */
  const edited = createMemo(() => (view() && chosen() && edits.program() ? target(edits.program()!, chosen()!) : null));
  const uses = () => allSteps(flow()?.items ?? []).filter((s) => targetId(s) === edited()?.id).length;
  /** What the panel says was changed: the step's message belongs to its call, the rest to what the call names. */
  const changed = (name: Name, value: string | number | null) => {
    const spot = chosen()?.spot, program = edits.program();
    if (name === "input") {
      const was = spot && program ? messageAt(program, spot) : null;
      // compared in the form the panel gives it back, so that undoing by hand leaves nothing pending
      if (was) edits.change(`use:${spot}`, name, value, JSON.stringify(fromText(toText(was.blocks), was.sources)));
      return;
    }
    if (name === "answers") {
      // the fields belong to the schema, which other calls may share
      const schema = chosen()?.schema;
      const was = schema && program ? shapeOf(program, schema) : null;
      if (was) edits.change(`schema:${schema}`, name, value, shaped(was));
      return;
    }
    const target = edited();
    if (name === "connection") {
      if (target && program) edits.change(target.id, name, value, connectionOf(program, target.name) ? JSON.stringify(connectionOf(program, target.name)) : null);
      return;
    }
    if (name === "rights") {
      const was = target && program ? rightsOf(program, target.name) : null;
      if (target && was) edits.change(target.id, name, value, granted(was));
      return;
    }
    if (target) edits.change(target.id, name, value, target.fields.find((f) => f.name === name)?.value ?? null);
  };

  const sheet = (): Sheet => ({ folder: folderOf(props.file), ...sheetFor(chosen()!, named(chosen()!), edited(), edits.program()!, edits.values(), uses(), editable(), {
    locked: (name, how) => t("sb-locked", { name, how }), file: t("sb-locked-kind"), shared: (count) => t("sb-shared", { count }),
    unknown: (runner) => t("sb-unknown-runner", { runner }), runners: PROVIDERS.flatMap((p) => (p.block ? [p.id, p.block] : [p.id])),
  }) });
  const declared = (type: string): string[] => (view() ? (edits.program()?.body ?? []).filter((d: { type: string }) => d.type === type).map((d: { name: string }) => d.name) : []);
  const addStep = async (what: Added) => {
    const spot = chosen()?.spot;
    // what is pending goes in the same save, so no change is lost to the new line
    const text = edits.draft();
    if (!spot || text === null) return;
    if (edits.count() > 0 && !(await edits.save())) return;
    const after = insert(edits.source(), edits.program()!, spot, what);
    if (after === null) return edits.say(t("sb-add-nowhere"));
    pick(null);
    await edits.write(after, false, [{ who: what.kind === "approve" ? "" : what.name, what: "added", before: "", after: what.kind === "approve" ? what.question : what.name }]);
  };
  /** What the run says of the picked step, for the top of its panel. */
  const said = (): Ran | null => {
    const step = chosen(), now = run();
    if (!step || !now) return null;
    const title = t("sb-this-run");
    const is = now.live.steps[step.key];
    if (!is) return { title, line: t(!["agent", "check", "approve"].includes(step.kind) ? "sb-run-silent" : now.until === null ? "sb-state-waiting" : "sb-run-not-reached") };
    const more = [is.times > 1 ? t("sb-times", { count: is.times }) : "", is.ms ? lasted(is.ms) : "", is.cost ? money(is.cost) : ""].filter(Boolean);
    const output = is.output === undefined ? undefined : typeof is.output === "string" ? is.output : JSON.stringify(is.output, null, 2);
    return { title, state: is.state, line: [t(`sb-state-${is.state}`), ...more].join(" · "), error: is.error, output };
  };
  const turning = () => wires().find((w) => w.key && w.key === arrow());
  /** A step's name, or a folded group's. */
  const called = (s: Step) => {
    const folded = steps().get(s.key)?.folded;
    // a folded question is said as it is when open
    if (folded?.answers) return kept.choices().titles[s.key] ?? [folded.over, folded.when ? t("sb-only-if", { when: folded.when }) : ""].filter(Boolean).join(" · ");
    return folded ? (kept.choices().titles[s.key] ?? titled(folded)) : named(s);
  };

  /** Where a group's name is on the drawing, open or shut. */
  const place = (group: string): Point | null => {
    const f = drawing()?.frames.find((x) => x.id === group);
    if (f) { const at = f.ask ?? f; return [at.x + at.w / 2, at.y]; }
    const n = steps().get(group);
    return n ? [n.x + drawing()!.shape.w / 2, n.y] : null;
  };
  /** The drawing changes size around the group, which stays where the person pressed it. */
  const fold = (group: string) => {
    pick(null);
    const before = place(group);
    kept.fold(group);
    requestAnimationFrame(() => {
      const after = place(group);
      if (!before || !after) return;
      const c = camera();
      setCamera({ ...c, x: c.x + (before[0] - after[0]) * c.z, y: c.y + (before[1] - after[1]) * c.z });
      board?.querySelector<HTMLElement>(`[data-step="${CSS.escape(group)}"], [data-group="${CSS.escape(group)}"] .sb__question`)?.focus({ preventScroll: true });
    });
  };

  /** Set while a press turns into a drag, so letting go does not also open the step. */
  let dragged = false;
  const press = (e: PointerEvent, s: Step) => {
    dragged = false;
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement, from = { x: e.clientX, y: e.clientY };
    let by: [number, number] = [0, 0];
    const move = (m: PointerEvent) => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      const z = camera().z;
      by = [Math.round(dx / z / 8) * 8, Math.round(dy / z / 8) * 8];
      el.style.translate = `${by[0]}px ${by[1]}px`;
      el.toggleAttribute("data-blocked", !fits(drawing()!, s.key, by));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.style.translate = "";
      el.removeAttribute("data-blocked");
      // let go on another step, it stays where it was
      if (dragged && (by[0] || by[1]) && fits(drawing()!, s.key, by)) kept.take(as(), s.key, by);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  /** Alt and an arrow move the focused step, for those who do not drag. */
  const nudge = (e: KeyboardEvent) => {
    if (walk(e)) return;
    const key = (e.target as HTMLElement).dataset.step;
    const by = ({ ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] } as Record<string, [number, number]>)[e.key];
    if (!e.altKey || !key || !by) return;
    e.preventDefault();
    if (!fits(drawing()!, key, by)) return;
    kept.take(as(), key, by);
    requestAnimationFrame(() => board?.querySelector<HTMLElement>(`[data-step="${CSS.escape(key)}"]`)?.focus());
  };

  const centre = (x: number, y: number, z = Math.max(camera().z, 0.8), covered = 0) => {
    if (board) setCamera({ z, x: (board.clientWidth - covered) / 2 - x * z, y: board.clientHeight / 2 - y * z });
  };
  /** Picks a step and brings it to the middle, opening whatever folded group it is in. */
  const go = (s: Step, focus = true) => {
    for (const group of whole()!.frames) if (group.keys.includes(s.key) && kept.choices().folded.includes(group.id)) kept.fold(group.id);
    setFinding(false);
    setArrow(null);
    setPicked(s.key);
    requestAnimationFrame(() => {
      const n = steps().get(s.key);
      if (!n) return;
      centre(n.x + drawing()!.shape.w / 2, n.y + drawing()!.shape.h / 2, undefined, PANEL);
      if (focus) board?.querySelector<HTMLElement>(`[data-step="${CSS.escape(s.key)}"]`)?.focus({ preventScroll: true });
    });
  };
  const visit = (group: { id: string; keys: string[] }) => {
    // opened if it, or a group around it, is folded
    for (const outer of whole()!.frames) if (group.keys.every((k) => outer.keys.includes(k)) && kept.choices().folded.includes(outer.id)) kept.fold(outer.id);
    requestAnimationFrame(() => {
      const f = drawing()?.frames.find((x) => x.id === group.id);
      if (f) centre(f.x + f.w / 2, f.y + f.h / 2, Math.min(1, (board!.clientWidth - 320) / f.w, (board!.clientHeight - 80) / f.h));
    });
  };
  /** Arrows follow the flow: on, back, and across to the other side of a branch. */
  const walk = (e: KeyboardEvent): boolean => {
    const key = (e.target as HTMLElement).dataset.step;
    if (!key || e.altKey || e.ctrlKey || e.metaKey || !e.key.startsWith("Arrow") || !laid()) return false;
    const all = laid()!.wires;
    const down = way() === "down";
    const sideways = down ? e.key === "ArrowLeft" || e.key === "ArrowRight" : e.key === "ArrowUp" || e.key === "ArrowDown";
    const across = sideways ? besides(all, key) : null;
    const to = across ? across[(across.indexOf(key) + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : across.length - 1)) % across.length] : next(all, key, e.key === (down ? "ArrowUp" : "ArrowLeft"))[0];
    e.preventDefault();
    const s = step(to);
    if (s && to !== key) go(s);
    return true;
  };

  const fit = () => {
    const d = drawing();
    if (!d || !board) return;
    // the legend lies over the foot of the board
    const room = board.clientHeight - 56;
    const z = Math.max(0.2, Math.min(1, (board.clientWidth - 48) / d.width, (room - 48) / d.height));
    setCamera({ z, x: (board.clientWidth - d.width * z) / 2 - d.x * z, y: Math.max(24, (room - d.height * z) / 2) - d.y * z });
  };

  /** A flow just opened or turned: from its start, at a size that can be read. "See all" shows the rest. */
  const start = () => {
    const d = drawing();
    if (!d || !board) return;
    const down = d.way === "down";
    const z = Math.max(0.6, Math.min(1, (board.clientWidth - 48) / d.width));
    // the way the flow starts is in sight if it does not all fit
    const x = d.width * z <= board.clientWidth ? (board.clientWidth - d.width * z) / 2 : down ? board.clientWidth / 2 - (d.nodes[0]!.x + d.shape.w / 2) * z : 24;
    const y = down ? 24 : Math.max(24, (board.clientHeight - 56 - d.height * z) / 2);
    setCamera({ z, x: x - d.x * z, y: y - d.y * z });
  };
  const face = (next: Way) => {
    if (next === way()) return;
    pick(null);
    turnTo(next);
    requestAnimationFrame(start);
  };

  const show = (next: Cards) => {
    if (next === cards()) return;
    draw(next);
    requestAnimationFrame(start);
  };
  // `C` changes the cards, from anywhere that is not somewhere to type
  createEffect(() => null, () => {
    const press = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input, textarea, select, [contenteditable]") || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "z" && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); if (edits.count() > 0 || edits.previous() !== null) edits.undo(); else kept.undo(); return; }
      if (key !== "c" || e.ctrlKey || e.metaKey) return;
      show(cards() === "compact" ? "detailed" : "compact");
    };
    // here `Ctrl K` looks for a step, so it is taken before the menu's own search hears it
    const find = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setFinding(!finding());
    };
    window.addEventListener("keydown", press);
    window.addEventListener("keydown", find, true);
    return () => {
      window.removeEventListener("keydown", press);
      window.removeEventListener("keydown", find, true);
    };
  });

  async function look(path: string): Promise<void> {
    try {
      const text = await backend.readSb(path);
      if (text === seen) return;
      seen = text;
      const first = !view();
      const program = JSON.parse(await backend.parseSb(path));
      edits.read(text, program);
      setView(toView(program));
      setProblem("");
      if (first) requestAnimationFrame(start);
    } catch (error) {
      setProblem(String(error instanceof Error ? error.message : error));
    }
  }

  createEffect(() => props.file, (path) => {
    void look(path);
    const again = setInterval(() => void look(path), EVERY);
    return () => clearInterval(again);
  });

  const zoom = (factor: number, at?: { x: number; y: number }) => {
    const c = camera();
    const z = Math.min(1.6, Math.max(0.2, c.z * factor));
    const x = at?.x ?? (board?.clientWidth ?? 0) / 2, y = at?.y ?? (board?.clientHeight ?? 0) / 2;
    setCamera({ z, x: x - ((x - c.x) / c.z) * z, y: y - ((y - c.y) / c.z) * z });
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const box = board!.getBoundingClientRect();
    const c = camera();
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.0022), { x: e.clientX - box.left, y: e.clientY - box.top });
    else setCamera({ ...c, x: c.x - e.deltaX - (e.shiftKey ? e.deltaY : 0), y: c.y - (e.shiftKey ? 0 : e.deltaY) });
  };
  const drag = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest("button, input, .sb__hit, .sb-turn, .sb-index, .sb-find, .sb-run, .sb-bar, .sb-add, .sb-diff")) return;
    pick(null);
    const from = { x: e.clientX, y: e.clientY }, c = camera();
    const move = (m: PointerEvent) => setCamera({ ...c, x: c.x + m.clientX - from.x, y: c.y + m.clientY - from.y });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <section class="sb" aria-label={t("sb-drawing")} onKeyDown={(e) => { if (e.key === "Escape" && (picked() || arrow())) { e.preventDefault(); e.stopPropagation(); pick(null); } }}>
      <header class="sb__head">
        <b title={props.file}>{props.file.split(/[\\/]/).pop()}</b>
        <span>{t("sb-edit-note")}</span>
        <Show when={(view()?.flows.length ?? 0) > 1}>
          <label>{t("sb-flow")} <select onChange={(e) => { setName(e.currentTarget.value); pick(null); requestAnimationFrame(start); }}><For each={view()!.flows}>{(f) => <option value={f.name} selected={f.name === flow()?.name}>{f.name}</option>}</For></select></label>
        </Show>
        <span class="sb__space" />
        <div class="sb-toggle" role="group" aria-label={t("sb-way")}>
          <For each={["down", "right"] as Way[]}>{(w) => <button type="button" aria-pressed={way() === w ? "true" : "false"} onClick={() => face(w)}>{t(`sb-way-${w}`)}</button>}</For>
        </div>
        <div class="sb-toggle" role="group" aria-label={t("sb-cards")}>
          <For each={["compact", "detailed"] as Cards[]}>{(c) => <button type="button" aria-pressed={cards() === c ? "true" : "false"} title={`${t(`sb-cards-${c}`)} (C)`} onClick={() => show(c)}>{t(`sb-cards-${c}`)}</button>}</For>
        </div>
        <button type="button" class="button" title="Ctrl K" onClick={() => setFinding(!finding())}>{t("sb-find-short")}</button>
        <button type="button" class="button" aria-pressed={indexing() ? "true" : "false"} onClick={() => setIndexing(!indexing())}>{t("sb-index")}</button>
        <Show when={kept.undoable()}><button type="button" class="button" title="Ctrl+Z" onClick={kept.undo}>{t("sb-undo")}</button></Show>
        <Show when={anyMoved()}><button type="button" class="button" title={t("sb-tidy-title")} onClick={() => kept.tidy(as())}>{t("sb-tidy")}</button></Show>
        <button type="button" class="button" onClick={() => zoom(0.8)} aria-label={t("sb-further")}>−</button>
        <button type="button" class="button" onClick={() => zoom(1.25)} aria-label={t("sb-closer")}>+</button>
        <button type="button" class="button" onClick={fit}>{t("sb-fit")}</button>
        <button type="button" class="button" onClick={openSb}>{t("sb-open-other")}</button>
        <button type="button" class="button button--primary" disabled={!flow() || Boolean(problem()) || edits.count() > 0 || running.run()?.until === null} onClick={() => setAsking(true)}>{t("sb-run")}</button>
      </header>
      <Show when={edits.count() > 0 || edits.saved() || edits.problem()}>
        <div class="sb-save" role="status">
          <Show when={edits.problem()} fallback={<span data-pending={edits.count() > 0 ? "" : undefined}>{edits.count() > 0 ? t("sb-edit-pending", { count: edits.count() }) : t("sb-edit-saved")}</span>}>
            <span class="sb-save__problem">{edits.problem() === "sb-edit-moved" ? t("sb-edit-moved") : edits.problem()}</span>
          </Show>
          <span class="sb__space" />
          <button type="button" class="button" onClick={() => setSeeing(true)}>{t("sb-edit-see")}</button>
          <button type="button" class="button" title="Ctrl+Z" onClick={edits.undo}>{t("sb-undo")}</button>
          <Show when={edits.count() > 0}>
            <button type="button" class="button" onClick={edits.discard}>{t("sb-edit-discard")}</button>
            <button type="button" class="button button--primary" onClick={() => void edits.save()}>{t("sb-edit-save")}</button>
          </Show>
        </div>
      </Show>
      <Show when={problem()}><p class="sb__problem" role="alert"><b>{t(view() ? "sb-broken" : "sb-broken-first")}</b><span>{problem()}</span></p></Show>
      <div class="sb__body">
        <div class="sb__board" onKeyDown={nudge} ref={(el) => { board = el; el.addEventListener("wheel", wheel, { passive: false }); new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })).observe(el); }} onPointerDown={drag}>
          <Show when={drawing()} fallback={<Show when={!problem()}><p class="sb__wait">{t("sb-loading")}</p></Show>}>
            <div class="sb__world" data-way={way()} style={{ width: `${drawing()!.width}px`, height: `${drawing()!.height}px`, transform: `translate(${camera().x}px, ${camera().y}px) scale(${camera().z})` }}>
              <For each={drawing()!.frames}>{(f) => <GroupFrame frame={f} name={kept.choices().titles[f.id]} rename={(title) => kept.name(f.id, title)} fold={() => fold(f.id)} />}</For>
              <svg class="sb__wires" width={drawing()!.width} height={drawing()!.height} aria-hidden="true">
                <defs>
                  <marker id="sb-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker>
                  <marker id="sb-arrow-loop" class="loop" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker>
                  <marker id="sb-arrow-on" class="on" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" /></marker>
                </defs>
                <For each={wires()}>{(w, i) => {
                  const on = () => (lit()?.wires.has(i()) ?? false) || (w.key !== "" && w.key === arrow());
                  return (
                    <>
                      <path class="sb__wire" data-on={on() ? "" : undefined} data-dim={lit() && !on() ? "" : undefined} data-loop={w.curve ? "" : undefined} d={rounded(w.points, w.curve ? 0 : 12)} marker-end={!w.to ? undefined : on() ? "url(#sb-arrow-on)" : w.curve ? "url(#sb-arrow-loop)" : "url(#sb-arrow)"} />
                      {/* wide and unseen, so a thin line can be pressed; the panel offers the same from the keyboard */}
                      <Show when={w.key}><path class="sb__hit" d={rounded(w.points)} onClick={() => { setPicked(null); setArrow(w.key); }}><title>{t("sb-turn")}</title></path></Show>
                    </>
                  );
                }}</For>
              </svg>
              <For each={drawing()!.labels}>{(l) => <span class="sb__label" style={{ left: `${l.x}px`, top: `${l.y}px` }}>{l.say === "value" ? l.text : t(`sb-${l.say}`)}</span>}</For>
              <For each={drawing()!.nodes}>{(n) => (
                <Show when={n.folded} fallback={<StepNode node={n} cards={cards()} shape={drawing()!.shape} picked={picked() === n.step.key} dim={dim(n.step.key)} state={stateOf(n.step.key)} press={press} pick={(s) => { if (!dragged) pick(s); }} />}>
                  <GroupNode node={n} shape={drawing()!.shape} name={called(n.step)} dim={dim(n.step.key)} state={stateOf(n.step.key)} press={press} open={() => { if (!dragged) fold(n.step.key); }} />
                </Show>
              )}</For>
            </div>
          </Show>
          <Show when={asking() && flow()}>
            <RunDialog file={props.file} flow={flow()!} env={view()!.env} sends={destinations(edits.program()!)} close={() => setAsking(false)} go={(args, dry, wanted) => { setAsking(false); void running.start(flow()!.name, allSteps(flow()!.items), args, dry, wanted); }} />
          </Show>
          <Show when={run()}><RunBar run={run()!} stop={running.stop} answer={running.answer} forget={running.forget} /></Show>
          <Show when={finding() && whole()}><Finder steps={allSteps(flow()!.items)} go={(s) => go(s)} close={() => setFinding(false)} /></Show>
          <Show when={indexing() && whole()}><GroupIndex groups={whole()!.frames} titles={kept.choices().titles} go={visit} close={() => setIndexing(false)} /></Show>
          <Show when={drawing() && !picked() && (drawing()!.width * camera().z > size().w || drawing()!.height * camera().z > size().h)}>
            <Minimap drawing={drawing()!} camera={camera()} board={size()} go={(x, y) => centre(x, y, camera().z)} />
          </Show>
          <Show when={flow()}>
            <div class="sb__legend">
              <span><i class="sb__dot sb__dot--key" />{t("sb-optional")}</span>
              <span>{t("sb-hint")}</span>
              <Show when={flow()!.other.length}><details><summary>{t("sb-other")} ({flow()!.other.length})</summary><pre>{flow()!.other.join("\n")}</pre></details></Show>
            </div>
          </Show>
        </div>
        <Show when={turning()} keyed>{(w) => (
          <div class="sb-turn" role="dialog" aria-label={t("sb-turn")}>
            <header><b>{t("sb-turn")}</b><button type="button" class="sb-icon" aria-label={t("sb-close")} onClick={() => setArrow(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
            <Sides from={called(step(w.from)!)} to={called(step(w.to)!)} sides={kept.choices().sides[w.key]} down={way() === "down"} turn={(sides) => kept.turn(w.key, sides)} />
          </div>
        )}</Show>
        <Show when={chosen() && edits.program()}>
          <StepSheet stamp={`${chosen()!.key} ${edited()?.id} ${edits.turn()} ${editable()}`} sheet={sheet} ran={said()} change={changed} close={() => pick(null)} />
        </Show>
        <Show when={editable() && chosen()?.spot}>
          <AddStep after={called(chosen()!)} agents={declared("AgentDeclaration")} checks={declared("CheckDeclaration")} add={(what) => void addStep(what)} />
        </Show>
        <Show when={seeing()}>
          <Changes items={edits.changed()} before={edits.count() > 0 ? edits.source() : edits.previous() ?? edits.source()} after={edits.count() > 0 ? edits.draft()! : edits.source()} close={() => setSeeing(false)} />
        </Show>
      </div>
    </section>
  );
}
