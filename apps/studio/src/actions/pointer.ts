import { addAfter, select, snap, world } from "./navigate";
import { H, W, isLoop } from "../core/geometry";
import { bodyOf, canConnect, connect, patch, uid } from "../core/graph";
import { type ProviderId } from "../core/providers";
import { prefill } from "../core/rules";
import { requestMove } from "../features/providers/move";
import { cameraNow, look } from "../state/camera";
import { animate, drag } from "../state/motion";
import { change, now, setOpen, setSelected } from "../state/store";
import { type From, say, setCarried, setDragged, setPalette, setPanning, setWire } from "../state/ui";
import { tr } from "../i18n";

/** Picks a kind of agent up with the pointer; dropped on a step, that step changes hands. */
export function dragAgent(e: PointerEvent, to: ProviderId): void {
  if (e.button !== 0) return;
  const from = { x: e.clientX, y: e.clientY };
  const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 6) { setDragged(to); setCarried({ x: ev.clientX, y: ev.clientY }); document.body.style.cursor = "grabbing"; } };
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.cursor = "";
    if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) <= 6) return;
    const card = document.elementsFromPoint(ev.clientX, ev.clientY).map((el) => el.closest<HTMLElement>(".card[data-agent]")).find(Boolean);
    setDragged(null);
    if (card) { setPalette(null); requestMove([card.dataset.card!], to); }
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

// ---- pointer: pan, move cards, pull wires --------------------------------------------------------------------------
function track(event: PointerEvent, move: (e: PointerEvent, dx: number, dy: number) => void, end: (e: PointerEvent, moved: boolean) => void): void {
  const { clientX: x, clientY: y } = event;
  let moved = false;
  const onMove = (e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - x, e.clientY - y) < 4) return;
    moved = true;
    move(e, e.clientX - x, e.clientY - y);
  };
  const onUp = (e: PointerEvent) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    // a finger's tap is answered here; the click the browser sends after it would press whatever just opened under it
    if (e.pointerType === "touch" && !moved) window.addEventListener("touchend", (t) => t.preventDefault(), { once: true, passive: false });
    end(e, moved);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
}

export function panStart(event: PointerEvent): void {
  if (event.button !== 0 && event.button !== 1) return;
  const from = cameraNow();
  track(event, (_, dx, dy) => { setPanning(true); look({ ...from, x: from.x + dx, y: from.y + dy }); }, (_, moved) => {
    setPanning(false);
    if (!moved) { setSelected(null); setOpen(false); setPalette(null); }
  });
}

export function cardStart(event: PointerEvent, id: string): void {
  if (event.button !== 0) return;
  event.stopPropagation();
  // a loop carries what it repeats along
  const moving = [id, ...(isLoop(now().steps[id]!.kind) ? bodyOf(now(), id) : [])].map((key) => ({ ...now().steps[key]! }));
  const tag = `move-${uid()}`;
  track(event, (_, dx, dy) => {
    drag.id = moving.length === 1 ? id : "";
    const z = cameraNow().z;
    change((f) => moving.reduce((out, s) => patch(out, s.id, { x: snap(s.x + dx / z), y: snap(s.y + dy / z) }), f), tag);
  }, (_, moved) => { drag.id = ""; animate(); if (!moved) select(id, true); else setSelected(id); });
}

const cardAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-card]") as HTMLElement | null)?.dataset.card ?? null;

export function wireStart(event: PointerEvent, from: From): void {
  // the right button only opens the menu
  if (event.button !== 0) return;
  event.stopPropagation();
  event.preventDefault();
  track(event, (e) => {
    const over = cardAt(e.clientX, e.clientY);
    setWire({ from, ...world(e.clientX, e.clientY), over: over && canConnect(now(), from.id, over) ? over : null });
  }, (e, moved) => {
    setWire(null);
    if (!moved) return addAfter(from.id, from.out);
    const over = cardAt(e.clientX, e.clientY);
    if (over && over !== from.id) {
      if (canConnect(now(), from.id, over)) change((f) => prefill(connect(f, from.id, from.out, over), over));
      else say(tr("no-circle"));
    } else {
      const at = world(e.clientX, e.clientY);
      setPalette({ from, at: { x: at.x, y: at.y - H / 2 }, screen: { x: e.clientX, y: e.clientY } });
    }
  });
}

export const centre = (at: { x: number; y: number }) => ({ x: at.x - W / 2, y: at.y - H / 2 });
