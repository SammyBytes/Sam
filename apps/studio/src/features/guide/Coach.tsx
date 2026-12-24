// What the tutorial draws over the editor: a light on what to use now, a note beside it, and a hand that shows the
// gesture to whoever stops. Nothing blocks the pointer except the note itself.
import { For, Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { drop } from "../../actions/steps";
import { pretty } from "../../core/data";
import { confirming, setConfirming } from "../../state/execution";
import { run, startRun } from "../../state/rehearsal";
import { now, open, setOpen, setSelected } from "../../state/store";
import { modelsOf, palette, setPalette } from "../../state/ui";
import { runner } from "../../state/runner";
import { providerOf, type ProviderId } from "../../core/providers";
import { detail, fork, question, reader, replier, shapeDone, tryWay, type ShapeBeat } from "./shape";
import { LAST, buildOwn, ending, lessonOf, numberOf, startCoach, taught, type Beat, addStep, advance, agentStep, beat, clearBoard, doItForMe, done, found, helper, missing, otherStep, prompt, stopCoach } from "./lessons";
import { tr } from "../../i18n";
import { chapterBeat, chapterOf } from "./chapters";
import "../../styles/coach.css";
import { lock } from "./lock";

type Box = { x: number; y: number; w: number; h: number };
/** Seconds without doing anything before the hand shows up, and before offering to do it. */
const SHOW_HAND = 6;
const OFFER = 14;

const WAY = ["add", "join", "job", "data", "rehearse"] as const;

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
  const [hints, setHints] = createSignal(0);
  const [cleared, setCleared] = createSignal(false);
  const [sample, setSample] = createSignal("");
  const [missed, setMissed] = createSignal(false);
  const [nudged, setNudged] = createSignal(false);
  // something else was tried: the note says "here first"
  let calm: ReturnType<typeof setTimeout> | undefined;
  const unlock = lock(() => props.at, () => { setNudged(false); clearTimeout(calm); requestAnimationFrame(() => setNudged(true)); calm = setTimeout(() => setNudged(false), 1600); },
    // the reply is what is being written now: the agent that reads stays closed
    (at, target) => (at === "s-use" && !!target.closest(`[data-card="${reader()?.id}"]`)) || !!chapterBeat(at)?.never?.(target),
    (at) => chapterBeat(at)?.open());
  onCleanup(unlock);
  let since = Date.now();
  const touched = () => { since = Date.now(); setIdle(0); };
  window.addEventListener("pointerdown", touched, true);
  window.addEventListener("keydown", touched, true);
  const clock = setInterval(() => { setTick((n) => n + 1); setIdle(Math.floor((Date.now() - since) / 1000)); }, 200);
  onCleanup(() => {
    clearInterval(clock);
    window.removeEventListener("pointerdown", touched, true);
    window.removeEventListener("keydown", touched, true);
    delete document.body.dataset.coach;
  });
  createEffect(() => props.at, (at) => { document.body.dataset.coach = at; touched(); setHints(0); setMissed(false); });
  // the person does it, a moment passes to see it, and the next thing comes
  createEffect(() => [props.at, done(props.at, cleared())] as const, ([at, ok]) => {
    if (!ok) return;
    // a result is read at the person's own pace
    // neither is writing: they say when the sentence is finished
    if (["rehearse", "real", "job", "s-fields", "s-detail", "s-use", "s-try"].includes(at) || chapterBeat(at)?.manual) return;
    const wait = 900;
    const timer = setTimeout(() => { if (beat() === at && untrack(() => done(at, cleared()))) advance(); }, wait);
    return () => clearTimeout(timer);
  });
  // a wire let go on empty space is not an error: say where it goes
  createEffect(() => props.at === "join" && !!palette(), (dropped) => { if (dropped) { setPalette(null); setMissed(true); } });

  /** While a flow of their own is being built, a hint points where the lesson for that part did. */
  // an empty board always shows where to start
  const showing = (): Beat | null => (props.at !== "free" ? props.at : cleared() && (hints() > 1 || missing() === "add") ? (missing() as Beat | null) : null);
  const target = (): Box | null => {
    tick();
    const at = showing();
    if (at === "add") return palette() ? boxOf(".palette") : boxOf(".coach-spot");
    if (at === "join") { const a = boxOf('.out[data-from="start"] .port--out'), b = boxOf(".card[data-agent]"); return a && b ? around(a, b) : null; }
    if (at === "job") return boxOf(open() ? ".does" : ".card[data-agent]");
    if (at === "data") {
      // the light takes in the list it asks to pick from
      const does = boxOf(open() ? ".does" : ".card[data-agent]"), list = boxOf(".does .editor__menu");
      return does && list ? around(does, list) : does;
    }
    if (at === "rehearse") return run().on ? null : boxOf(".top__run");
    const aim = at && taught(at) ? aimOf(at) : null;
    if (at === "s-use" && replier() && open()) {
      const does = boxOf(".does"), list = boxOf(".does .editor__menu");
      return does && list ? around(does, list) : does;
    }
    return aim ? boxOf(aim) : null;
  };
  const card = (id: string | undefined) => `.card[data-card="${id}"]`;
  const plus = (id: string | undefined, out: string) => `.out[data-from="${id}"]${out ? `[data-branch="${out}"]` : ""} .out__add`;
  /** What to use now in lesson 2. */
  const shapeAim = (at: string): string | null => {
    if (at === "s-fields") return open() ? (question() ? ".answers-to .fieldrow" : '.answers-to [data-add="boolean"]') : card(reader()?.id);
    if (at === "s-detail") return open() ? '.answers-to [data-add="string"]' : card(reader()?.id);
    if (at === "s-decide") return palette() ? '.palette .steps button[data-kind="if"]' : plus(reader()?.id, "");
    if (at === "s-use") return !replier() ? (palette() ? ".palette .agents" : plus(fork()?.id, "yes")) : open() ? ".does" : card(replier()?.id);
    return at === "s-try" && !run().on ? ".top__run" : null;
  };
  const aimOf = (at: string): string | null => (chapterOf(at) ? (chapterBeat(at)?.aim() ?? null) : shapeAim(at));
  /** Where the next card belongs: right of the input, level with it. */
  const spot = () => {
    tick();
    const input = boxOf('.card[data-card="start"]');
    return input ? { x: input.x + input.w + 190, y: input.y + input.h / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const hand = (): { from: { x: number; y: number }; to: { x: number; y: number } } | null => {
    tick();
    if (idle() < SHOW_HAND || palette()) return null;
    const at = showing();
    const to = (s: string) => { const b = boxOf(s); return b ? middle(b) : null; };
    const a = at === "add" ? to(".coach-spot") : at === "join" ? to('.out[data-from="start"] .port--out') : at === "job" ? to(open() ? ".does .editor__box" : ".card[data-agent]") : at === "data" ? to(open() ? ".does .editor__add" : ".card[data-agent]") : at === "rehearse" && !run().on ? to(".top__run") : null;
    const aim = at && taught(at) ? aimOf(at) : null;
    const tap = aim ? to(aim) : a;
    if (at && taught(at)) return tap ? { from: tap, to: tap } : null;
    const b = at === "join" ? to(".card[data-agent]") : a;
    return a && b ? { from: a, to: b } : null;
  };
  let note: HTMLElement | undefined;
  /** Beside what it talks about, and never over the panel, the list or what is lit. */
  const place = () => {
    const b = target();
    const w = note?.offsetWidth ?? 340, h = note?.offsetHeight ?? 200, gap = 18, edge = 16;
    const right = window.innerWidth - w - edge, bottom = window.innerHeight - h - edge;
    const spots = [
      ...(b ? [{ x: b.x, y: b.y + b.h + gap }, { x: b.x - w - gap, y: b.y }, { x: b.x + b.w + gap, y: b.y }, { x: b.x, y: b.y - h - gap }] : []),
      { x: edge, y: bottom }, { x: right, y: bottom }, { x: edge, y: 70 }, { x: right, y: 70 },
    ].map((p) => ({ x: Math.min(Math.max(edge, p.x), right), y: Math.min(Math.max(edge, p.y), bottom) }));
    const panel = boxOf(".bench");
    // what must stay free counts far more than the cards, which are only better left in sight
    const busy = [b, panel, boxOf(".palette"), boxOf(".does .editor__menu")].filter((o) => !!o);
    const cards = [...document.querySelectorAll(".card")].map((el) => el.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    // left of the panel is free room even when nothing else is
    if (panel) spots.push({ x: Math.max(edge, panel.x - w - gap), y: bottom }, { x: Math.max(edge, panel.x - w - gap), y: 70 });
    const covered = (p: { x: number; y: number }, o: Box) => Math.max(0, Math.min(p.x + w, o.x + o.w) - Math.max(p.x, o.x)) * Math.max(0, Math.min(p.y + h, o.y + o.h) - Math.max(p.y, o.y));
    const cost = (p: { x: number; y: number }) => busy.reduce((sum, o) => sum + covered(p, o!) * 1000, 0) + cards.reduce((sum, o) => sum + covered(p, o), 0);
    const best = spots.reduce((found, p) => (cost(p) < cost(found) ? p : found), spots[0]!);
    return { left: `${best.x}px`, top: `${best.y}px` };
  };

  const id = (): Beat => props.at;
  const name = () => providerOf(helper() as ProviderId).title;
  const names = () => found().map((p) => providerOf(p as ProviderId).title).join(", ");
  const title = () => (id() === "real" && done("real", false) ? tr("coach-real-done-title") : id() === "add" && palette() && modelsOf() ? tr("coach-add-model-title") : tr(`coach-${id()}-title`));
  const line = () => {
    if (id() === "add") return otherStep() ? tr("coach-add-other") : palette() && modelsOf() ? tr("coach-add-model", { name: modelsOf()! }) : palette() ? tr(found().length ? "coach-add-pick" : "coach-add-pick-any", { name: names() }) : tr("coach-add");
    if (id() === "join") return missed() ? tr("coach-join-missed") : tr("coach-join");
    if (id() === "job" && !open()) return tr("coach-job-open");
    if (id() === "data" && !open()) return tr("coach-job-open");
    if (id() === "rehearse" && run().on) return tr(run().done ? "coach-rehearse-done" : "coach-rehearse-going");
    if (id() === "real") return run().error ? tr("coach-real-failed") : run().real ? tr(run().done ? "coach-real-done" : "coach-real-going") : tr("coach-real", { name: name() });
    if (id() === "free") {
      if (!cleared()) return tr("coach-free");
      const lacking = missing();
      return lacking && hints() > 0 ? tr(`coach-hint-${lacking}`) : tr("coach-free-goal");
    }
    if (id() === "s-try" && run().on) return tr(!run().done ? "coach-rehearse-going" : sawNo() ? "coach-s-try-both" : "coach-s-try-yes");
    if (id() === "s-use" && replier() && !open()) return tr("coach-job-open");
    if (id() === "s-fields" && question()) return tr("coach-s-named");
    if (id() === "s-detail" && detail()) return tr("coach-s-named");
    if (id() === "s-use" && replier()) return tr("coach-s-use-insert", { detail: detail()?.name ?? "" });
    if (id() === "s-use") return tr("coach-s-use", { name: name() });
    if (chapterOf(id()) && id().endsWith("-try") && run().on) return tr(run().done ? `coach-${id()}-done` : `coach-${id()}`);
    // what was asked is done: the note stops asking
    if (chapterBeat(id())?.manual && !id().endsWith("-try") && done(id(), false)) return tr(`coach-${id()}-done`);
    return tr(`coach-${id()}`);
  };
  /** What the agent will be handed: the words written, and the person's text once it is in. */
  const envelope = () => {
    const parts = prompt().split(/(\{[^{}]+\})/).filter(Boolean);
    return (
      <div class="coach__envelope">
        <small>{tr("coach-receives")}</small>
        <p>{parts.length ? parts.map((p) => (p.startsWith("{") ? <span class="coach__text">{pretty(p.slice(1, -1))}</span> : p)) : tr("coach-nothing")}</p>
        <Show when={!parts.some((p) => p.startsWith("{"))}><span class="coach__gap" data-later={id() === "job" ? "" : undefined}>{tr(id() === "job" ? "coach-text-later" : "coach-text-missing")}</span></Show>
      </div>
    );
  };
  const offers = () => idle() >= OFFER && !run().on && (chapterOf(id()) ? !!chapterBeat(id()) && !chapterBeat(id())!.done() : ["add", "join", "job", "data", "rehearse", "s-fields", "s-decide", "s-detail", "s-use", "s-try"].includes(id()) && !(id().startsWith("s-") && shapeDone(id() as ShapeBeat)));
  const at = () => lessonOf(id()).indexOf(id()) + 1;
  /** Whether the other way was already walked. */
  const [sawNo, setSawNo] = createSignal(false);

  return (
    <Show when={!confirming()}>
      <Show when={target()}>{(b) => <div class="coach-light" style={{ left: `${b().x - 10}px`, top: `${b().y - 10}px`, width: `${b().w + 20}px`, height: `${b().h + 20}px` }} />}</Show>
      <Show when={showing() === "add" && !palette()}>
        <button type="button" class="coach-spot" style={{ left: `${spot().x - 70}px`, top: `${spot().y - 26}px` }} onPointerDown={(e) => e.stopPropagation()} onClick={() => addStep(spot())}>{tr("coach-add-button")}</button>
      </Show>
      <Show when={hand()}>{(g) => <div class="coach-hand" data-still={g().from === g().to ? "" : undefined} style={{ left: `${g().from.x}px`, top: `${g().from.y}px`, "--dx": `${g().to.x - g().from.x}px`, "--dy": `${g().to.y - g().from.y}px` }} />}</Show>
      <aside class="coach" data-nudge={nudged() ? "" : undefined} role="status" aria-live="polite" ref={(el) => (note = el)} style={place()}>
        <Show when={at() > 0}><small class="coach__step">{tr("coach-progress", { at: at(), of: lessonOf(id()).length })}<i style={{ width: `${(at() / lessonOf(id()).length) * 100}%` }} /></small></Show>
        <b>{title()}</b>
        <p>{line()}</p>
        <Show when={nudged()}><p class="coach__first">{tr("coach-this-first")}</p></Show>
        <Show when={id() === "job" || id() === "data"}>{envelope()}</Show>
        {/* on their own: the way is listed, and each part ticks off as it is done */}
        <Show when={id() === "free" && cleared()}>
          <ol class="coach__way">
            <For each={WAY}>{(part, i) => <li data-done={missing() === null || i() < WAY.indexOf(missing()!) ? "" : undefined}>{tr(`coach-way-${part}`)}</li>}</For>
          </ol>
        </Show>
        <Show when={id() === "rehearse" && !run().on}>
          <textarea rows="3" placeholder={tr("coach-paste")} aria-label={tr("coach-paste")} onInput={(e) => setSample(e.currentTarget.value)} />
          <button type="button" class="coach__do" onClick={() => { setOpen(false); setSelected(null); void startRun(now(), sample().trim() || tr("coach-sample"), {}); }}>{tr("coach-rehearse-button")}</button>
        </Show>
        <div>
          <Show when={id() === "s-try" && done(id(), cleared()) && !sawNo()}><button type="button" class="coach__do" onClick={() => { setSawNo(true); tryWay(false); }}>{tr("coach-s-try-no")}</button></Show>
          <Show when={(["job", "rehearse", "real", "s-fields", "s-detail", "s-use"].includes(id()) || (id() === "s-try" && sawNo()) || chapterBeat(id())?.manual) && done(id(), cleared())}><button type="button" class="coach__do" onClick={advance}>{tr("coach-next")}</button></Show>
          <Show when={ending(id()) && numberOf(id()) < LAST}><button type="button" class="coach__do" onClick={() => startCoach(numberOf(id()) + 1)}>{tr("coach-next-lesson")}</button></Show>
          <Show when={id() === "add" && otherStep()}><button type="button" class="coach__do" onClick={() => drop(otherStep()!)}>{tr("remove")}</button></Show>
          <Show when={offers()}><button type="button" class="coach__do" onClick={() => doItForMe(id(), spot(), sample())}>{tr("coach-for-me")}</button></Show>
          <Show when={id() === "real" && !run().real}>
            <Show when={runner()}><button type="button" class="coach__do" disabled={!agentStep()} onClick={() => setConfirming(true)}>{tr("run")}</button></Show>
            <button type="button" onClick={advance}>{tr("coach-not-now")}</button>
          </Show>
          <Show when={id() === "real" && run().error}><button type="button" onClick={advance}>{tr("coach-not-now")}</button></Show>
          <Show when={id() === "free" && !cleared()}><button type="button" class="coach__do" onClick={() => { clearBoard(); setCleared(true); }}>{tr("coach-clear")}</button></Show>
          <Show when={id() === "free" && cleared()}><button type="button" onClick={() => setHints(hints() + 1)}>{tr("coach-hint")}</button></Show>
          <Show when={ending(id()) && numberOf(id()) === LAST}><button type="button" class="coach__do" onClick={buildOwn}>{tr("coach-build-own")}</button></Show>
          <button type="button" class="coach__quiet" onClick={stopCoach}>{ending(id()) ? tr("done") : tr("coach-leave")}</button>
        </div>
      </aside>
    </Show>
  );
}
