import { createSignal } from "solid-js";
import { type ProviderId } from "../core/providers";

export type From = { id: string; out: string };

/** The palette open at a point: what a new card would hang from, and where it would sit. */
export type Palette = { from?: From; at: { x: number; y: number }; screen: { x: number; y: number } };

export type Wire = { from: From; x: number; y: number; over: string | null };

export const [palette, setPalette] = createSignal<Palette | null>(null);

export const [wire, setWire] = createSignal<Wire | null>(null);

export const [toast, setToast] = createSignal<{ text: string; undo: boolean; key: number } | null>(null);

export const [panning, setPanning] = createSignal(false);

/** A decision with two sides being removed: which one stays is asked first. */
export const [asking, setAsking] = createSignal<string | null>(null);

let toasts = 0;

export function say(text: string, withUndo = false): void {
  const key = ++toasts;
  setToast({ text, undo: withUndo, key });
  setTimeout(() => { if (toasts === key) setToast(null); }, 3600);
}

/** A kind of agent being dragged from the menu onto a step, to change who does it. */
export const [dragged, setDragged] = createSignal<ProviderId | null>(null);

export const [carried, setCarried] = createSignal({ x: 0, y: 0 });

export const [sheet, setSheet] = createSignal<"help" | "code" | null>(null);

export const [menu, setMenu] = createSignal(false);

/** Where a right click asked for its menu; `card` when it was on a step. */
export type Spot = { x: number; y: number; card?: string };
export const [context, setContext] = createSignal<Spot | null>(null);

/** The agent whose models the add menu is showing, by name; the tutorial follows what is on screen. */
export const [modelsOf, setModelsOf] = createSignal<string | null>(null);
