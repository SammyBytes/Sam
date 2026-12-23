

export type ProviderId = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "custom";

/** A variable Sam reads with env("NAME"). `usual` is the value most people want. */
export type Var = { name: string; label: string; secret?: boolean; optional?: boolean; usual?: string };

export type Model = { id: string; label: string; short: string };

export type Provider = {
  id: ProviderId; title: string; hint: string;
  /** Its own drawing and colour, so agents are told apart at a glance. */
  glyph?: string; color: string;
  /** A `runner:` on this machine; otherwise an HTTP `provider`. */
  local: boolean;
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

const m = (id: string, label: string, short = id): Model => ({ id, label, short });

const key = (prefix: string): Var => ({ name: `${prefix}_API_KEY`, label: "Clave", secret: true });

export const PROVIDERS: Provider[] = [
  { id: "claude", title: "Anthropic", hint: "Puede cambiar tus archivos", color: "#e8956a", local: true, block: "", keys: "https://console.anthropic.com/settings/keys",
    models: [m("sonnet", "equilibrado", "Sonnet"), m("haiku", "rápido", "Haiku"), m("opus", "el mejor", "Opus"), m("fable", "el más potente", "Fable")], env: [{ ...key("ANTHROPIC"), optional: true }] },
  { id: "opencode", title: "OpenCode", hint: "En tu equipo, solo responde", color: "#53c4e0", local: true, block: "", models: [m("default", "el que ya usas", "el tuyo")], env: [] },
  { id: "openai", title: "OpenAI", hint: "Los GPT, por internet", color: "#4cc38a", local: false, block: "OpenAI", strict: true, url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys",
    models: [m("gpt-5-mini", "rápido", "5 mini"), m("gpt-5", "el mejor", "GPT-5"), m("gpt-4.1", "anterior", "4.1")], env: [key("OPENAI")] },
  { id: "openrouter", title: "OpenRouter", hint: "Muchos modelos, una clave", color: "#9d8df8", local: false, block: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys",
    models: [m("anthropic/claude-sonnet-5-5", "equilibrado", "Sonnet"), m("openai/gpt-5", "el mejor", "GPT-5"), m("google/gemini-2.5-pro", "de Google", "Gemini")], env: [key("OPENROUTER")] },
  { id: "groq", title: "Groq", hint: "Contesta muy rápido", color: "#f2766b", local: false, block: "Groq", strict: true, url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys",
    models: [m("openai/gpt-oss-20b", "rápido", "20b"), m("openai/gpt-oss-120b", "el mejor", "120b")], env: [key("GROQ")] },
  { id: "ollama", title: "Ollama", hint: "Gratis, en tu equipo", color: "#d9dbe3", local: false, block: "Ollama", url: "http://localhost:11434/v1",
    strict: true,
    models: [m("llama3.2", "ligero", "Llama"), m("qwen3", "equilibrado", "Qwen"), m("gpt-oss:20b", "el mejor", "gpt-oss")], env: [] },
  { id: "custom", title: "Propio", hint: "Tu servidor, tipo OpenAI", glyph: "M5 4h14v6H5zM5 14h14v6H5zM8 7h.01M8 17h.01", color: "#b0a99f", local: false, block: "Custom",
    models: [m("mi-modelo", "tu modelo", "tu modelo")], env: [key("CUSTOM_OPENAI"), { name: "CUSTOM_OPENAI_BASE_URL", label: "Dirección del servidor", usual: "http://localhost:8080/v1" }] },
];

export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;

/** The names a new agent gets before it has one of its own. */
export const isDefaultName = (name: string): boolean => [...PROVIDERS.map((p) => p.title), "Claude", "Otro servidor", "Tu servidor"].some((t) => new RegExp(`^(Agente )?${t}( \\d+)?$`).test(name));

/** Families that answer a general instruction well. */
const GENERAL = ["llama", "qwen", "gemma", "mistral", "phi", "gpt-oss"];
const rank = (name: string) => { const at = GENERAL.findIndex((family) => name.startsWith(family)); return at < 0 ? GENERAL.length : at; };
const short = (name: string) => name.split("/").pop()!.replace(/:latest$/, "");

/** The models each local tool says it can run. Claude Code lists none: its names (`sonnet`…) already follow the newest. */
export type Installed = { ollama?: readonly string[]; opencode?: readonly string[] };

/** Offers exactly what is there, so a new download shows up by itself. Nothing known leaves the list as it was. */
export function useInstalled({ ollama = [], opencode = [] }: Installed): void {
  if (ollama.length) providerOf("ollama").models = [...ollama].sort((a, b) => rank(a) - rank(b)).map((name) => m(name, "descargado", short(name)));
  if (opencode.length) providerOf("opencode").models = [m("default", "el que ya usas", "el tuyo"), ...opencode.map((name) => m(name, name.split("/")[0]!, short(name)))];
}

/** Whether a tool can run this model. `llama3.2` and `llama3.2:latest` are the same download. */
export function runnable(provider: ProviderId, model: string, have: Installed): boolean {
  const names = provider === "ollama" || provider === "opencode" ? have[provider] : undefined;
  if (!names?.length || (provider === "opencode" && model === "default")) return true;
  return names.includes(model) || names.includes(`${model}:latest`);
}
