// Commands: what the app can do, how to find one by typing, and how to match a shortcut.

export type Command = {
  id: string;
  title: string;
  /** Shown beside the title, to tell similar commands apart ("Flow", "View", "Nodes"). */
  group: string;
  /** Like `mod+o`, `mod+shift+k` or `escape`. `mod` is Ctrl, or Cmd on a Mac. */
  keys?: string;
  /** Whether it can run right now. A command that cannot is not offered. */
  enabled: () => boolean;
  run: () => void;
};

type KeyEvent = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"> & { code?: string };

/**
 * Whether this key press is the shortcut. Modifiers must match exactly (an extra Shift or Alt is a different shortcut).
 * `mod` is Ctrl, or Cmd on a Mac; `ctrl` is always the Control key (on a Mac, Control+Tab and Cmd+Tab are different things).
 */
export function matchesShortcut(event: KeyEvent, keys: string): boolean {
  const parts = keys.toLowerCase().split("+");
  const key = parts.pop();
  const wants = new Set(parts);
  // With Shift held, some systems (GTK) report Tab as a key of its own.
  const name = event.key.toLowerCase();
  // With Shift, the digit row writes symbols that differ between keyboards: go by the key itself.
  const digit = wants.has("shift") && /^\d$/.test(key ?? "") && event.code === `Digit${key}`;
  const same = key === "tab" ? name === "tab" || name === "iso_left_tab" || name === "backtab" || event.code === "Tab" : name === key || digit;
  return (
    same &&
    (wants.has("ctrl") ? event.ctrlKey && !event.metaKey : (event.ctrlKey || event.metaKey) === wants.has("mod")) &&
    event.shiftKey === wants.has("shift") &&
    event.altKey === wants.has("alt")
  );
}

const WORDS: Record<string, string> = { escape: "Esc", enter: "Enter", tab: "Tab" };

/** A shortcut as the person reads it: `Ctrl O`, or `⌘ O` on a Mac. */
export function showShortcut(keys: string, mac: boolean): string {
  return keys
    .split("+")
    .map((part) => (part === "mod" ? (mac ? "⌘" : "Ctrl") : part === "ctrl" ? (mac ? "⌃" : "Ctrl") : part === "shift" ? (mac ? "⇧" : "Shift") : part === "alt" ? (mac ? "⌥" : "Alt") : (WORDS[part] ?? part.toUpperCase())))
    .join(" ");
}

/** Lower is better; `null` when `title` does not match. A start-of-word hit beats a hit inside a word, which beats letters in order. */
function score(query: string, title: string): number | null {
  const text = title.toLowerCase();
  const at = text.indexOf(query);
  if (at === 0 || (at > 0 && /\s/.test(text[at - 1]!))) return at;
  if (at > 0) return 100 + at;
  let next = 0;
  for (const char of query) {
    next = text.indexOf(char, next);
    if (next < 0) return null;
    next += 1;
  }
  return 1000 + next;
}

/** The commands that match `query`, best first. An empty query keeps every command in its original order. */
export function rankCommands<T extends { title: string }>(commands: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return commands;
  return commands
    .map((command, index) => ({ command, index, value: score(q, command.title) }))
    .filter((hit): hit is { command: T; index: number; value: number } => hit.value !== null)
    .sort((a, b) => a.value - b.value || a.index - b.index)
    .map((hit) => hit.command);
}

/** What to offer before the person types: the `limit` most used, most used first. Never-used commands follow in their original order. */
export function suggestCommands<T extends { id: string }>(commands: T[], uses: Record<string, number>, limit = 5): T[] {
  return commands
    .map((command, index) => ({ command, index, count: uses[command.id] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.command);
}
