import { mayOpen } from "../features/guide/lessons";
import { GAP_X, placeAfter, rect } from "../core/geometry";
import { next, outputs } from "../core/graph";
import { cameraNow, focusOn, makeSpace } from "../state/camera";
import { run } from "../state/rehearsal";
import { now, open, setOpen, setSelected } from "../state/store";
import { say, setPalette } from "../state/ui";
import { tr } from "../i18n";

export const world = (x: number, y: number) => { const c = cameraNow(); return { x: (x - c.x) / c.z, y: (y - c.y) / c.z }; };

export const snap = (v: number) => Math.round(v / 8) * 8;

export function select(id: string | null, edit = false): void {
  if (run().on) return void setSelected(id);
  const bench = id !== null && (edit || open()) && mayOpen();
  setSelected(id);
  setOpen(bench);
  if (id && bench) makeSpace(id);
  else if (id) focusOn(id);
}

/** Opens the palette to add after an output (by default the first free or main one). */
export function addAfter(id: string, out?: string, screen?: { x: number; y: number }): void {
  const step = now().steps[id];
  if (!step) return;
  const all = outputs(step.kind).filter((o) => o.id !== "body" || out === "body");
  if (!all.length) return say(tr("end-is-end"));
  const chosen = out ?? (all.find((o) => !next(now(), id, o.id)) ?? all.at(-1))!.id;
  const at = placeAfter(now(), id, chosen);
  const c = cameraNow();
  setPalette({ from: { id, out: chosen }, at, screen: screen ?? { x: at.x * c.z + c.x, y: at.y * c.z + c.y } });
}

export function insertOn(from: string, out: string, to: string, screen: { x: number; y: number }): void {
  const a = rect(now(), from), b = now().steps[to]!;
  setPalette({ from: { id: from, out }, at: { x: Math.max(a.x + a.w + GAP_X, b.x), y: b.y }, screen });
}
