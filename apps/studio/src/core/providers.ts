import { tr } from "../i18n";


export type ProviderId = "claude" | "antigravity" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "custom";

/** A variable Sam reads with env("NAME"). `usual` is the value most people want. */
export type Var = { name: string; label: string; secret?: boolean; optional?: boolean; usual?: string };

export type Model = { id: string; label: string; short: string; tier?: string; level?: string };

export type Provider = {
  id: ProviderId; title: string; hint: string;
  /** Its own drawing and colour, so agents are told apart at a glance. */
  glyph?: string; color: string;
  /** A `runner:` on this machine; otherwise an HTTP `provider`. */
  local: boolean;
  /** It can be allowed to change files, in a copy kept apart. */
  canWrite?: boolean;
  /** The `.sb` name of the provider block. */
  block: string;
  models: Model[];
  env: Var[];
  /** Where to get a key. */
  keys?: string;
  /** The address of its API, written in the `.sb`; `custom` reads it from a variable instead. */
  url?: string;
  strict?: boolean;
};

/** How much of a model it is, said in the chosen language; `plain` keeps the words given. */
const m = (id: string, tier: string, short = id): Model => ({ id, tier, get label() { return TIERS.has(tier) ? tr(`tier-${tier}`) : tier; }, short });
const TIERS = new Set(["balanced", "fast", "best", "strong", "previous", "google", "light", "mine", "downloaded", "in-use", "your-model"]);

const key = (prefix: string): Var => ({ name: `${prefix}_API_KEY`, get label() { return tr("key"); }, secret: true });

export const PROVIDERS: Provider[] = [
  { id: "claude", title: "Anthropic", get hint() { return tr("may-change-files"); }, color: "#e8956a", local: true, canWrite: true, block: "", keys: "https://console.anthropic.com/settings/keys",
    models: [m("sonnet", "balanced", "Sonnet"), m("haiku", "fast", "Haiku"), m("opus", "best", "Opus"), m("fable", "strong", "Fable")], env: [{ ...key("ANTHROPIC"), optional: true }] },
  { id: "antigravity", title: "Antigravity", get hint() { return tr("may-change-files"); }, glyph: "M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z", color: "#3186ff", local: true, canWrite: true, block: "", models: [m("default", "in-use", tr("yours"))], env: [] },
  { id: "opencode", title: "OpenCode", get hint() { return tr("local-only-answers"); }, color: "#53c4e0", local: true, block: "", models: [m("default", "in-use", tr("yours"))], env: [] },
  { id: "openai", title: "OpenAI", get hint() { return tr("gpt-online"); }, color: "#4cc38a", local: false, block: "OpenAI", strict: true, url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys",
    models: [m("gpt-5-mini", "fast", "5 mini"), m("gpt-5", "best", "GPT-5"), m("gpt-4.1", "previous", "4.1")], env: [key("OPENAI")] },
  { id: "openrouter", title: "OpenRouter", get hint() { return tr("many-models"); }, color: "#9d8df8", local: false, block: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys",
    models: [m("anthropic/claude-sonnet-5-5", "balanced", "Sonnet"), m("openai/gpt-5", "best", "GPT-5"), m("google/gemini-2.5-pro", "google", "Gemini")], env: [key("OPENROUTER")] },
  { id: "groq", title: "Groq", get hint() { return tr("very-fast"); }, color: "#f2766b", local: false, block: "Groq", strict: true, url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys",
    models: [m("openai/gpt-oss-20b", "fast", "20b"), m("openai/gpt-oss-120b", "best", "120b")], env: [key("GROQ")] },
  { id: "ollama", title: "Ollama", get hint() { return tr("free-local"); }, color: "#d9dbe3", local: false, block: "Ollama", url: "http://localhost:11434/v1",
    strict: true,
    models: [m("llama3.2", "light", "Llama"), m("qwen3", "balanced", "Qwen"), m("gpt-oss:20b", "best", "gpt-oss")], env: [] },
  { id: "custom", get title() { return tr("own-server"); }, get hint() { return tr("own-server-hint"); }, glyph: "M5 4h14v6H5zM5 14h14v6H5zM8 7h.01M8 17h.01", color: "#b0a99f", local: false, block: "Custom",
    models: [m("mi-modelo", "your-model", tr("tier-your-model"))], env: [key("CUSTOM_OPENAI"), { name: "CUSTOM_OPENAI_BASE_URL", get label() { return tr("server-address"); }, usual: "http://localhost:8080/v1" }] },
];

export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;

/** The names a new agent gets before it has one of its own. */
export const isDefaultName = (name: string): boolean => [...PROVIDERS.map((p) => p.title), "Claude", tr("other-server"), "Propio", "Own", "Tu servidor", "Your server"].some((t) => new RegExp(`^(Agente )?${t}( agent)?( \\d+)?$`).test(name));

/** Families that answer a general instruction well. */
const GENERAL = ["llama", "qwen", "gemma", "mistral", "phi", "gpt-oss"];
const rank = (name: string) => { const at = GENERAL.findIndex((family) => name.startsWith(family)); return at < 0 ? GENERAL.length : at; };
const short = (name: string) => name.split("/").pop()!.replace(/:latest$/, "");

/** The models each local tool says it can run. Claude Code lists none: its names (`sonnet`…) already follow the newest. */
export type Installed = { antigravity?: readonly string[]; ollama?: readonly string[]; opencode?: readonly string[] };

/** How hard a model thinks, from least to most. */
const LEVELS = ["low", "medium", "high", "xhigh"];

/** `gemini-4-hydrogen-low`: the model, and how hard it thinks, which `agy` puts in the name. */
const effortModel = (id: string): Model => {
  const [, name, level] = /^(.*)-(low|medium|high|xhigh)$/.exec(id) ?? [id, id, undefined];
  return { ...m(id, level ?? name!, name!.replace(/^gemini-/, "")), ...(level ? { level } : {}) };
};

/** The levels of one model, in order. */
export const levelsOf = (models: readonly Model[], short: string): Model[] =>
  models.filter((x) => x.short === short && x.level).sort((a, b) => LEVELS.indexOf(a.level!) - LEVELS.indexOf(b.level!));

/** The same model at the level asked for, or the nearest there is to it (`medium` if none is asked). */
export const atLevel = (models: readonly Model[], short: string, level = "medium"): Model => {
  const own = levelsOf(models, short);
  return own.find((x) => x.level === level) ?? own.find((x) => x.level === "medium") ?? own[0] ?? models.find((x) => x.short === short)!;
};

/** A model's name and what sets this one apart from others of that name: how hard it thinks, or its size. */
export const parts = (x: Model): { name: string; tag?: string } => {
  if (x.level) return { name: x.short, tag: x.level };
  const at = x.short.lastIndexOf(":");
  return at > 0 ? { name: x.short.slice(0, at), tag: x.short.slice(at + 1) } : { name: x.short };
};

/** Whether two of them go by one name, so their tags have to tell them apart. */
export const repeated = (models: readonly Model[]): boolean => new Set(models.map((x) => parts(x).name)).size < models.length;

/** Each model once: its levels are chosen apart, they are not different models. */
export const oneEach = (models: readonly Model[]): Model[] =>
  [...new Set(models.map((x) => x.short))].map((short) => atLevel(models, short));

/** Offers exactly what is there, so a new download shows up by itself. Nothing known leaves the list as it was. */
export function useInstalled({ antigravity = [], ollama = [], opencode = [] }: Installed): void {
  if (antigravity.length) providerOf("antigravity").models = [m("default", "in-use", tr("yours")), ...antigravity.map(effortModel).sort((a, b) => a.short.localeCompare(b.short) || LEVELS.indexOf(a.level ?? "") - LEVELS.indexOf(b.level ?? ""))];
  if (ollama.length) providerOf("ollama").models = [...ollama].sort((a, b) => rank(a) - rank(b)).map((name) => m(name, "downloaded", short(name)));
  if (opencode.length) providerOf("opencode").models = [m("default", "in-use", tr("yours")), ...opencode.map((name) => m(name, name.split("/")[0]!, short(name)))];
}

/** Whether a tool can run this model. `llama3.2` and `llama3.2:latest` are the same download. */
export function runnable(provider: ProviderId, model: string, have: Installed): boolean {
  const names = provider === "antigravity" || provider === "ollama" || provider === "opencode" ? have[provider] : undefined;
  if (!names?.length || (provider !== "ollama" && model === "default")) return true;
  return names.includes(model) || names.includes(`${model}:latest`);
}
