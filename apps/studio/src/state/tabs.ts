// Which part of an agent's panel is on screen. The guides choose it too, to show what they talk about.
import { createSignal } from "solid-js";

export const TABS = ["task", "answer", "model", "rights", "settings"] as const;
export type Tab = (typeof TABS)[number];

export const [tab, setTab] = createSignal<Tab>("task");

export const TAB_ICON: Record<Tab, string> = {
  task: "M4 20l4-1L19 8l-3-3L5 16z",
  answer: "M4 8h13l-4-4M20 16H7l4 4",
  model: "M7 7h10v10H7zM10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3",
  rights: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  settings: "M4 17a8 8 0 1116 0M12 17l4-5",
};

/** Focus mode: the panel takes the whole window, to work on one step alone. */
export const [focused, setFocused] = createSignal(false);

/** The tab that holds a part of the panel, named by the selector a guide points at. */
const HOLDS: [string, Tab][] = [[".bench .who", "model"], [".who", "model"], [".does", "task"], [".answers-to", "answer"], [".rights", "rights"], [".limit", "settings"], [".more", "settings"]];

export function showTabFor(selector: string): void {
  const found = HOLDS.find(([part]) => selector.startsWith(part));
  if (found) setTab(found[1]);
}
