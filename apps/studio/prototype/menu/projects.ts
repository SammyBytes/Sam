// The rules behind the menu, with made-up projects. No interface here.

export type Project = { id: string; name: string; folder: string; hue: string; minutesAgo: number; pinned: boolean; running: boolean; agents: number };

const HUES = ["agent", "check", "decide", "each", "repeat", "ok"];

export const SAMPLE: Project[] = ["release-notes", "pr-review", "support-triage", "docs-translator", "incident-digest", "invoice-reader", "weekly-report", "seo-audit", "onboarding-bot", "changelog"].map((name, i) => ({
  id: name, name, folder: i % 3 === 2 ? "~/Work" : "~/Projects", hue: HUES[i % HUES.length]!,
  minutesAgo: [1, 25, 130, 300, 1500, 2900, 4400, 11000, 26000, 50000][i]!, pinned: i === 1, running: i === 2, agents: (i % 4) + 1,
}));

/** `demo`, then `demo-2`, `demo-3`…: a new project never lands on an existing folder. */
export function freeName(wanted: string, taken: readonly string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (!used.has(wanted.toLowerCase())) return wanted;
  let n = 2;
  while (used.has(`${wanted}-${n}`.toLowerCase())) n++;
  return `${wanted}-${n}`;
}

/** Two letters that tell projects apart when only the tile shows: `invoice-reader` is IR, `changelog` is CH. */
export function initials(name: string): string {
  const [first = "", second] = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return (second ? first[0]! + second[0]! : first.slice(0, 2)).toUpperCase();
}

export function ago(minutes: number): { unit: "now" | "minutes" | "hours" | "days" | "months"; count: number } {
  if (minutes < 2) return { unit: "now", count: 0 };
  if (minutes < 60) return { unit: "minutes", count: minutes };
  if (minutes < 1440) return { unit: "hours", count: Math.floor(minutes / 60) };
  if (minutes < 43200) return { unit: "days", count: Math.floor(minutes / 1440) };
  return { unit: "months", count: Math.floor(minutes / 43200) };
}

/** The id of the message that says why a name cannot be a project's; `null` when it can. The name becomes a folder. */
export function nameProblem(name: string): string | null {
  if (!name) return "name-empty";
  if (name.length > 64) return "name-long";
  if (name.startsWith(".")) return "name-dot";
  return /^[A-Za-z0-9._-]+$/.test(name) ? null : "name-chars";
}

export const pinned = (all: readonly Project[]) => all.filter((p) => p.pinned);
/** The latest ones that are not pinned. */
export const recent = (all: readonly Project[], most = 8) => all.filter((p) => !p.pinned).sort((a, b) => a.minutesAgo - b.minutesAgo).slice(0, most);
export const matching = (all: readonly Project[], text: string) => all.filter((p) => `${p.folder}/${p.name}`.toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => a.minutesAgo - b.minutesAgo);

export type Profile = { name: string; saved: boolean };
export type Provider = { name: string; hue: string; own?: boolean; profiles: Profile[] };

/** Saves a key under a profile. The first key of a provider needs no name; a new name never takes the place of another. */
export function addProfile(profiles: readonly Profile[], typed: string | undefined): Profile[] | null {
  const name = typed?.trim() || "Personal";
  if (profiles.some((p) => p.name.toLowerCase() === name.toLowerCase())) return null;
  return [...profiles, { name, saved: true }];
}

/** Providers that have no key and sign in with one. */
export const missing = (all: readonly Provider[]) => all.filter((p) => !p.own && !p.profiles.length).length;
