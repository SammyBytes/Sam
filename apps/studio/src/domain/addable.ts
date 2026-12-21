// The steps a person can add to a flow, as a list to show: the file's agents and checks, and the kinds that decide or repeat.

import type { Library } from "./library";
import type { NewStep } from "./rewrite/insert";

export type Addable = { id: string; label: string; hint: string; step: NewStep };
export type AddableGroup = { title: string; items: Addable[] };

export function addableGroups(library: Library | null): AddableGroup[] {
  const groups: AddableGroup[] = [
    { title: "Ask an agent", items: (library?.agents ?? []).map((a) => ({ id: `agent:${a.name}`, label: a.name, hint: a.runs === "provider" ? `Online · ${a.via}` : `On this computer · ${a.via}`, step: { kind: "agent", agent: a.name } })) },
    { title: "Run a check", items: (library?.checks ?? []).map((name) => ({ id: `check:${name}`, label: name, hint: "Runs a command", step: { kind: "check", check: name } })) },
    {
      title: "Decide and repeat",
      items: [
        { id: "branch", label: "Decision", hint: "Different steps if something is true", step: { kind: "branch" } },
        { id: "for", label: "For each", hint: "The same steps for every item", step: { kind: "for" } },
        { id: "loop", label: "Loop", hint: "Repeat until it works, up to a few times", step: { kind: "loop" } },
      ],
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}

/** The groups narrowed to what matches the words typed (every word must appear in the label or hint). */
export function filterGroups(groups: AddableGroup[], query: string): AddableGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => words.every((w) => `${item.label} ${item.hint}`.toLowerCase().includes(w))) }))
    .filter((group) => group.items.length > 0);
}
