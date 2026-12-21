import { createSignal } from "solid-js";

const KEY = "sam-studio-command-uses";

const stored = (): Record<string, number> => {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};

const [uses, setUses] = createSignal<Record<string, number>>(stored());

/** How many times each command has been run from the palette, by id. Kept on this machine only. */
export { uses as commandUses };

export function recordCommandUse(id: string): void {
  const next = { ...uses(), [id]: (uses()[id] ?? 0) + 1 };
  localStorage.setItem(KEY, JSON.stringify(next));
  setUses(next);
}
