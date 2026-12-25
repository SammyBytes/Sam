import { mayOpen } from "../features/guide/lessons";
import { insert, starter } from "../core/compose";
import { add, remove } from "../core/edit";
import { H, isLoop } from "../core/geometry";
import { bodyOf, freeName, next, uid } from "../core/graph";
import { copyField } from "../core/schema";
import { type Step } from "../core/types";
import { arrive, focusOn, makeSpace } from "../state/camera";
import { change, now, setOpen, setSelected } from "../state/store";
import { type Palette, say, setAsking, setPalette } from "../state/ui";
import { tr } from "../i18n";

export function choose(key: string, spot: Palette, extra: Partial<Step> = {}): void {
  let made = "";
  change((f) => { const result = insert(f, key, spot.at, spot.from, extra); made = result.id; return result.flow; });
  setPalette(null);
  setSelected(made);
  // a new step past the edge comes into view first, then room is made under it
  focusOn(made);
  if (!mayOpen()) return;
  setOpen(true);
  setTimeout(() => makeSpace(made), 440);
}

export function duplicate(id: string): void {
  const s = now().steps[id];
  if (!s || s.kind === "start" || isLoop(s.kind)) return;
  const name = freeName(now(), `${s.name} copia`);
  const copy = { ...s, id: uid(), name, x: s.x + 32, y: s.y + H + 32, fields: s.fields.map(copyField) };
  change((f) => add(f, copy));
  setSelected(copy.id);
  say(tr("duplicated"), true);
}

export function drop(id: string, keep?: "yes" | "no" | "none"): void {
  if (id === "start") return say("La entrada no se puede quitar.");
  const step = now().steps[id]!;
  if (step.kind === "if" && !keep && next(now(), id, "yes") && next(now(), id, "no")) return void setAsking(id);
  const inside = isLoop(step.kind) ? bodyOf(now(), id).length : 0;
  change((f) => remove(f, id, keep ?? (step.kind === "if" ? (next(f, id, "yes") ? "yes" : "no") : undefined)));
  setAsking(null);
  setSelected(null);
  setOpen(false);
  say(inside ? tr("removed-with", { name: step.name }) : tr("removed-one", { name: step.name }), true);
}

export function begin(key: string): void {
  change(() => starter(key));
  setSelected(null);
  setOpen(false);
  setTimeout(arrive, 30);
}

// ---- copy and paste: kept for the whole app, so a step can go from one project to another ---------------------------
const CLIP = "sam-clipboard";
export const canCopy = (id: string): boolean => { const s = now().steps[id]; return !!s && s.kind !== "start" && !isLoop(s.kind); };

export const clipboard = (): Step | null => {
  try {
    return JSON.parse(localStorage.getItem(CLIP) ?? "null") as Step | null;
  } catch {
    return null;
  }
};

export function copy(id: string): void {
  if (!canCopy(id)) return;
  localStorage.setItem(CLIP, JSON.stringify(now().steps[id]));
  say(tr("step-copied"));
}

export function paste(at?: { x: number; y: number }): void {
  const s = clipboard();
  if (!s) return;
  const taken = Object.values(now().steps).some((o) => o.name === s.name);
  const spot = at ?? { x: s.x + 32, y: s.y + H + 32 };
  const made = { ...s, id: uid(), name: taken ? freeName(now(), s.name) : s.name, x: spot.x, y: spot.y, fields: s.fields.map(copyField) };
  change((f) => add(f, made));
  setSelected(made.id);
}
