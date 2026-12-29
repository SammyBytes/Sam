// What each version brought, kept inside the app: nothing is fetched. A change with a `try` is one the person can
// open as an example, and is what the dialog after an update shows. Add a version here when raising it.
import { createSignal } from "solid-js";
import type { Icon } from "./parts";

export type Try = "keep" | "attach" | "api";
/** `area` is the label over the card; `icon` covers one with no picture. */
export type News = { id: string; area: "run" | "editor" | "app" | "learn"; icon?: Parameters<typeof Icon>[0]["name"]; try?: Try };
export type Release = { version: string; items: News[] };

/** Newest first. The words are `news-<id>` and `news-<id>-text`; one that can be tried has `news-<id>-try` too. */
export const RELEASES: Release[] = [
  { version: "0.1.0-alpha.6", items: [{ id: "keep", area: "run", try: "keep" }, { id: "history", area: "run", icon: "search" }, { id: "updates", area: "app", icon: "spark" }] },
  { version: "0.1.0-alpha.5", items: [{ id: "attach", area: "run", try: "attach" }] },
  { version: "0.1.0-alpha.4", items: [{ id: "api", area: "editor", try: "api" }, { id: "folder", area: "editor", icon: "folder" }, { id: "private", area: "editor", icon: "key" }] },
  { version: "0.1.0-alpha.3", items: [{ id: "learn", area: "learn", icon: "learn" }] },
];

/** The changes to show someone who opens `current` having last seen `seen`. A first install has nothing to catch
 *  up on; someone who used the app before this existed is shown only the version they are on. */
export function unseen(current: string, seen: string | null, used: boolean): News[] {
  const at = RELEASES.findIndex((r) => r.version === current);
  if (at < 0 || seen === current || (seen === null && !used)) return [];
  const before = RELEASES.findIndex((r) => r.version === seen);
  return RELEASES.slice(at, before < 0 ? at + 1 : before).flatMap((r) => r.items).filter((item) => item.try);
}

const KEY = "sam-news-seen";
export const [version, setVersion] = createSignal<string | null>(null);
/** What the dialog is showing; empty when it is closed. */
export const [showing, setShowing] = createSignal<News[]>([]);
/** The change being tried: its hint stays on screen over the example. */
export const [trying, setTrying] = createSignal<News | null>(null);

export function greet(current: string, used: boolean): void {
  setVersion(current);
  const items = unseen(current, localStorage.getItem(KEY), used);
  // remembered once the person closes the dialog, or at once when there is nothing to say
  if (items.length) setShowing(items);
  else localStorage.setItem(KEY, current);
}

export function seen(): void {
  const current = version();
  if (current) localStorage.setItem(KEY, current);
  setShowing([]);
}
