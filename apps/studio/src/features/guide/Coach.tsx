// What the tutorial draws over the editor: a light on the section in hand, a note that says what it is for, when
// to use it and what to do now, and a hand that shows the gesture to whoever stops.
import { showTabFor } from "../../state/tabs";
import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { setConfirming, confirming } from "../../state/execution";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { providerOf, type ProviderId } from "../../core/providers";
import { addStep } from "./spot";
import { LAST, advance, buildOwn, helper, startCoach, stepOf, stepsIn, stopCoach, type Beat } from "./lessons";
import { hasAgent } from "./course";
import { tr } from "../../i18n";
import "../../styles/coach.css";
import { lock } from "./lock";

type Box = { x: number; y: number; w: number; h: number };
/** Seconds without doing anything before the hand shows up, and before offering to do it. */
const SHOW_HAND = 6;
const OFFER = 14;

const boxOf = (selector: string): Box | null => {
  const r = document.querySelector(selector)?.getBoundingClientRect();
  return r && r.width ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
};
const around = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const middle = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export function Coach(props: { at: Beat }) {
  const [tick, setTick] = createSignal(0);
  const [idle, setIdle] = createSignal(0);
  const [nudged, setNudged] = createSignal(false);
  const step = () => stepOf(props.at);
  // something else was tried: the note says "here first"
  let calm: ReturnType<typeof setTimeout> | undefined;
  const unlock = lock(
    () => { const s = step(); return s ? { open: s.open(), board: !!s.board, ...(s.never ? { never: s.never } : {}) } : null; },
    () => { setNudged(false); clearTimeout(calm); requestAnimationFrame(() => setNudged(true)); calm = setTimeout(() => setNudged(false), 1600); },
  );
  onCleanup(unlock);
  let since = Date.now();
  const touched = () => { since = Date.now(); setIdle(0); };
  window.addEventListener("pointerdown", touched, true);
  window.addEventListener("keydown", touched, true);
  // a section low in the panel is brought into view, once
  let shown = "";
  const clock = setInterval(() => {
    setTick((n) => n + 1);
    setIdle(Math.floor((Date.now() - since) / 1000));
    const aim = step()?.aim();
    const key = `${props.at.lesson}.${props.at.at}.${aim}`;
    if (aim && key !== shown) showTabFor(aim);
    const part = aim && key !== shown ? document.querySelector(`.bench__body ${aim}`) : null;
    if (part) { shown = key; part.scrollIntoView({ block: "nearest" }); }
  }, 200);
  onCleanup(() => {
    clearInterval(clock);
    window.removeEventListener("pointerdown", touched, true);
    window.removeEventListener("keydown", touched, true);
    delete document.body.dataset.coach;
  });
  createEffect(() => `${props.at.lesson}.${props.at.at}`, (at) => { document.body.dataset.coach = at; touched(); });

  const done = () => { tick(); return !!step()?.done(); };
  const target = (): Box | null => {
    tick();
    const s = step();
    const aim = s?.aim();
    if (!s || !aim) return null;
    if (aim === "join") { const [a, b] = s.drag!().map(boxOf); return a && b ? around(a, b) : null; }
    const lit = boxOf(aim);
    // the light takes in the list it asks to pick from
    const list = aim.startsWith(".does") ? boxOf(".does .editor__menu") : null;
    return lit && list ? around(lit, list) : lit;
  };
  const hand = (): { from: { x: number; y: number }; to: { x: number; y: number } } | null => {
    tick();
    const s = step();
    if (!s || idle() < SHOW_HAND || done()) return null;
    if (s.drag) { const [a, b] = s.drag().map(boxOf); return a && b ? { from: middle(a), to: middle(b) } : null; }
    const lit = target();
    return lit ? { from: middle(lit), to: middle(lit) } : null;
  };

  /** Where the first card belongs: right of the input, level with it. */
  const spot = () => {
    tick();
    const input = boxOf('.card[data-card="start"]');
    return input ? { x: input.x + input.w + 190, y: input.y + input.h / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  let note: HTMLElement | undefined;
  /** Beside what it talks about, and never over the panel, the list or what is lit. */
  const place = () => {
    const b = target();
    const w = note?.offsetWidth ?? 340, h = note?.offsetHeight ?? 260, gap = 18, edge = 16;
    const right = window.innerWidth - w - edge, bottom = window.innerHeight - h - edge;
    const spots = [
      ...(b ? [{ x: b.x, y: b.y + b.h + gap }, { x: b.x - w - gap, y: b.y }, { x: b.x + b.w + gap, y: b.y }, { x: b.x, y: b.y - h - gap }] : []),
      { x: edge, y: bottom }, { x: right, y: bottom }, { x: edge, y: 70 }, { x: right, y: 70 },
    ].map((p) => ({ x: Math.min(Math.max(edge, p.x), right), y: Math.min(Math.max(edge, p.y), bottom) }));
    const panel = boxOf(".bench");
    // left of the panel is free room even when nothing else is
    if (panel) spots.push({ x: Math.max(edge, panel.x - w - gap), y: bottom }, { x: Math.max(edge, panel.x - w - gap), y: 70 });
    // what must stay free counts far more than the cards, which are only better left in sight
    const busy = [b, panel, boxOf(".palette"), boxOf(".does .editor__menu")].filter((o) => !!o);
    const cards = [...document.querySelectorAll(".card, .loop")].map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    const covered = (p: { x: number; y: number }, o: Box) => Math.max(0, Math.min(p.x + w, o.x + o.w) - Math.max(p.x, o.x)) * Math.max(0, Math.min(p.y + h, o.y + o.h) - Math.max(p.y, o.y));
    const cost = (p: { x: number; y: number }) => busy.reduce((sum, o) => sum + covered(p, o!) * 1000, 0) + cards.reduce((sum, o) => sum + covered(p, o), 0);
    const best = spots.reduce((found, p) => (cost(p) < cost(found) ? p : found), spots[0]!);
    return { left: `${best.x}px`, top: `${best.y}px` };
  };

  const key = () => `l${props.at.lesson}-${step()?.id ?? "end"}`;
  const name = () => providerOf(helper() as ProviderId).title;
  const said = (part: string) => tr(`${key()}-${part}`, { name: name() });
  const now = () => {
    // what was asked is done: the note says what happened
    if (done() && !run().error) { const after = said("done"); if (after !== `${key()}-done`) return after; }
    if (run().error && step()?.real) return tr("coach-real-failed");
    return said("do");
  };
  const at = () => props.at.at + 1;

  return (
    <Show when={!confirming()}>
      <Show when={target()}>{(b) => <div class="coach-light" style={{ left: `${b().x - 10}px`, top: `${b().y - 10}px`, width: `${b().w + 20}px`, height: `${b().h + 20}px` }} />}</Show>
      <Show when={step()?.id === "create" && (tick(), !document.querySelector(".palette"))}>
        <button type="button" class="coach-spot" style={{ left: `${spot().x - 70}px`, top: `${spot().y - 26}px` }} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => addStep(e.currentTarget.getBoundingClientRect())}>{tr("coach-add-button")}</button>
      </Show>
      <Show when={hand()}>{(g) => <div class="coach-hand" data-still={g().from.x === g().to.x && g().from.y === g().to.y ? "" : undefined} style={{ left: `${g().from.x}px`, top: `${g().from.y}px`, "--dx": `${g().to.x - g().from.x}px`, "--dy": `${g().to.y - g().from.y}px` }} />}</Show>
      <aside class="coach" data-nudge={nudged() ? "" : undefined} role="status" aria-live="polite" ref={(el) => (note = el)} style={place()}>
        <Show
          when={step()}
          fallback={<><small class="coach__step">{tr(`lesson-name-${props.at.lesson}`)}</small><b>{said("title")}</b><p>{tr(key(), { name: name() })}</p></>}
        >
          <small class="coach__step">{tr("coach-progress", { lesson: tr(`lesson-name-${props.at.lesson}`), at: at(), of: stepsIn(props.at.lesson) })}<i style={{ width: `${(at() / stepsIn(props.at.lesson)) * 100}%` }} /></small>
          <b>{said("title")}</b>
          <dl class="coach__facts">
            <dt>{tr("coach-for")}</dt><dd>{said("for")}</dd>
            <dt>{tr("coach-when")}</dt><dd>{said("when")}</dd>
            <dt data-now="">{tr("coach-now")}</dt><dd data-now="">{now()}</dd>
          </dl>
        </Show>
        <Show when={nudged()}><p class="coach__first">{tr("coach-this-first")}</p></Show>
        <div>
          <Show when={step() && done()}><button type="button" class="coach__do" onClick={advance}>{tr("coach-next")}</button></Show>
          <Show when={step() && !done() && !step()!.real && idle() >= OFFER && !run().on}><button type="button" class="coach__do" onClick={() => step()!.forMe()}>{tr("coach-for-me")}</button></Show>
          <Show when={step()?.real && !done()}>
            <Show when={runner() && !run().real}><button type="button" class="coach__do" disabled={(tick(), !hasAgent())} onClick={() => setConfirming(true)}>{tr("run")}</button></Show>
            <button type="button" onClick={advance}>{tr("coach-not-now")}</button>
          </Show>
          <Show when={!step() && props.at.lesson < LAST}><button type="button" class="coach__do" onClick={() => startCoach(props.at.lesson + 1)}>{tr("coach-next-lesson")}</button></Show>
          <Show when={!step() && props.at.lesson === LAST}><button type="button" class="coach__do" onClick={buildOwn}>{tr("coach-build-own")}</button></Show>
          <button type="button" class="coach__quiet" onClick={stopCoach}>{step() ? tr("coach-leave") : tr("done")}</button>
        </div>
      </aside>
    </Show>
  );
}
