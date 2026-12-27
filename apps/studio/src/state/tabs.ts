// Which part of an agent's panel is on screen. The guides choose it too, to show what they talk about.
import { createSignal } from "solid-js";

export const TABS = ["task", "answer", "rights", "settings"] as const;
export type Tab = (typeof TABS)[number];

export const [tab, setTab] = createSignal<Tab>("task");

/** The tab that holds a part of the panel, named by the selector a guide points at. */
const HOLDS: [string, Tab][] = [[".does", "task"], [".answers-to", "answer"], [".rights", "rights"], [".limit", "settings"], [".more", "settings"]];

export function showTabFor(selector: string): void {
  const found = HOLDS.find(([part]) => selector.startsWith(part));
  if (found) setTab(found[1]);
}
