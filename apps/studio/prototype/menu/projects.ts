// The rules behind the menu, with made-up projects. No interface here.

export type Project = {
  /** The full path of its folder. */
  id: string;
  name: string;
  /** The folder it is in, as the person reads it. */
  folder: string;
  hue: string;
  openedAt: number;
  pinned: boolean;
  running: boolean;
  /** How many agents its flow has, once it is known. */
  agents?: number;
  /** Its folder is not there any more. */
  missing?: boolean;
};

/** What is remembered between sessions: only this. */
export type Stored = { path: string; at: number; pinned: boolean };

const HUES = ["agent", "check", "decide", "each", "repeat", "ok"];
const hueOf = (name: string) => HUES[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % HUES.length]!;

/** `~/Documents` rather than the whole path of the person's own folder. */
export const short = (path: string, home: string): string => (home && (path === home || path.startsWith(`${home}/`) || path.startsWith(`${home}\\`)) ? `~${path.slice(home.length)}` : path);

export function toProject(stored: Stored, home: string): Project {
  const cut = Math.max(stored.path.lastIndexOf("/"), stored.path.lastIndexOf("\\"));
  const name = stored.path.slice(cut + 1);
  return { id: stored.path, name, folder: short(stored.path.slice(0, cut), home), hue: hueOf(name), openedAt: stored.at, pinned: stored.pinned, running: false };
}

export const toStored = (project: Project): Stored => ({ path: project.id, at: project.openedAt, pinned: project.pinned });

/** What was saved, leaving out anything that is not a project. */
export function readStored(text: string | null): Stored[] {
  try {
    const list: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(list) ? list.filter((s): s is Stored => typeof s?.path === "string" && typeof s.at === "number" && typeof s.pinned === "boolean") : [];
  } catch {
    return [];
  }
}

export const minutesSince = (at: number): number => Math.max(0, Math.floor((Date.now() - at) / 60_000));

/** Made-up projects, for trying the menu in a browser. */
export const SAMPLE: Project[] = ["release-notes", "pr-review", "support-triage", "docs-translator", "incident-digest", "invoice-reader", "weekly-report", "seo-audit", "onboarding-bot", "changelog"].map((name, i) => ({
  id: `/home/demo/${i % 3 === 2 ? "Work" : "Projects"}/${name}`, name, folder: i % 3 === 2 ? "~/Work" : "~/Projects", hue: HUES[i % HUES.length]!,
  openedAt: Date.now() - [1, 25, 130, 300, 1500, 2900, 4400, 11000, 26000, 50000][i]! * 60_000, pinned: i === 1, running: i === 2, agents: (i % 4) + 1,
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
export const recent = (all: readonly Project[], most = 8) => all.filter((p) => !p.pinned).sort((a, b) => b.openedAt - a.openedAt).slice(0, most);
export const matching = (all: readonly Project[], text: string) => all.filter((p) => `${p.folder}/${p.name}`.toLowerCase().includes(text.trim().toLowerCase())).sort((a, b) => b.openedAt - a.openedAt);

export type Profile = { name: string; var: string };
/** `env` is the variable of the first profile; `main` names the profile new agents use. */
export type Provider = { name: string; hue: string; env?: string; own?: boolean; main?: string; profiles: Profile[] };

export const PROVIDERS: Provider[] = [
  { name: "OpenAI", hue: "ok", env: "OPENAI_API_KEY", profiles: [] },
  { name: "Groq", hue: "object", env: "GROQ_API_KEY", profiles: [] },
  { name: "OpenRouter", hue: "choice", env: "OPENROUTER_API_KEY", profiles: [] },
  { name: "Claude Code", hue: "decide", own: true, profiles: [] },
  { name: "OpenCode", hue: "each", own: true, profiles: [] },
];

/** The first profile uses the provider's own variable; the others add their name: `OPENAI_API_KEY_WORK`. */
export function profileVar(env: string, name: string, taken: readonly Profile[]): string {
  const used = new Set(taken.map((p) => p.var));
  if (!used.has(env)) return env;
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 40).replace(/^_+|_+$/g, "") || "2";
  let next = `${env}_${slug}`;
  for (let n = 2; used.has(next); n++) next = `${env}_${slug}_${n}`;
  return next;
}

/** The profiles after adding one, or `null` if the name is taken. The first one needs no name. */
export function addProfile(profiles: readonly Profile[], typed: string | undefined, env: string): Profile[] | null {
  const name = typed?.trim() || "Personal";
  if (profiles.some((p) => p.name.toLowerCase() === name.toLowerCase())) return null;
  return [...profiles, { name, var: profileVar(env, name, profiles) }];
}

/** Names and variables of the profiles: what is remembered. Never a key. */
export function readProfiles(text: string | null): Provider[] {
  let stored: Record<string, { main?: unknown; profiles?: unknown }> = {};
  try {
    stored = JSON.parse(text ?? "{}") ?? {};
  } catch {
    // unreadable: start over; the keys are still in the keychain
  }
  return PROVIDERS.map((p) => {
    const list = stored[p.name]?.profiles;
    const main = stored[p.name]?.main;
    const profiles = p.env && Array.isArray(list) ? list.filter((x): x is Profile => typeof x?.name === "string" && typeof x.var === "string" && x.var.startsWith(p.env!)) : [];
    return { ...p, ...(typeof main === "string" ? { main } : {}), profiles };
  });
}

export const writeProfiles = (all: readonly Provider[]): string => JSON.stringify(Object.fromEntries(all.filter((p) => !p.own).map((p) => [p.name, { main: p.main, profiles: p.profiles.map((x) => ({ name: x.name, var: x.var })) }])));

/** What the keychain has decides: a profile without its key goes, a key without a profile (saved from a flow) gets one. */
export function matchKeys(all: readonly Provider[], saved: readonly string[]): Provider[] {
  return all.map((p) => {
    if (!p.env) return p;
    const profiles = p.profiles.filter((x) => saved.includes(x.var));
    if (saved.includes(p.env) && !profiles.some((x) => x.var === p.env)) {
      const name = ["Personal", "Personal 2", "Personal 3"].find((n) => !profiles.some((x) => x.name === n)) ?? p.env;
      profiles.unshift({ name, var: p.env });
    }
    return { ...p, profiles };
  });
}

/** Providers that have no key and sign in with one. */
export const missing = (all: readonly Provider[]) => all.filter((p) => !p.own && !p.profiles.length).length;

export const AGENT_NAMES = { claude: "Claude Code", opencode: "OpenCode", ollama: "Ollama" } as const;
/** Where each one says how to install it. */
export const AGENT_SITES = { claude: "code.claude.com/docs", opencode: "opencode.ai", ollama: "ollama.com/download" } as const;

/** The message that says how an agent is: ready, installed but not started, or not there. */
export const agentState = (agent: { installed: boolean; running: boolean | null }): "agent-ready" | "agent-stopped" | "agent-missing" =>
  !agent.installed ? "agent-missing" : agent.running === false ? "agent-stopped" : "agent-ready";
