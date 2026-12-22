// The kinds of agent node: one for every runner and HTTP provider Sam supports, with what each needs to work.

export type ProviderId = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "custom";
/** A variable Sam reads with env("NAME"). `usual` is the value most people want. */
export type Var = { name: string; label: string; secret?: boolean; optional?: boolean; usual?: string };
export type Model = { id: string; label: string };
export type Provider = {
  id: ProviderId; title: string; hint: string;
  /** Its own mark and colour, so agents are told apart at a glance. */
  mark: string; color: string;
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

const m = (id: string, label: string): Model => ({ id, label });
const key = (prefix: string): Var => ({ name: `${prefix}_API_KEY`, label: "Clave", secret: true });

export const PROVIDERS: Provider[] = [
  { id: "claude", title: "Anthropic", hint: "Claude, en tu equipo", mark: "A", color: "#e8956a", local: true, block: "", keys: "https://console.anthropic.com/settings/keys",
    models: [m("sonnet", "equilibrado"), m("haiku", "rápido y barato"), m("opus", "el más capaz")], env: [{ ...key("ANTHROPIC"), optional: true }] },
  { id: "opencode", title: "OpenCode", hint: "Tu OpenCode, en tu equipo", mark: "OC", color: "#53c4e0", local: true, block: "", models: [m("default", "el que tengas puesto")], env: [] },
  { id: "openai", title: "OpenAI", hint: "GPT", mark: "AI", color: "#4cc38a", local: false, block: "OpenAI", strict: true, url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys",
    models: [m("gpt-5-mini", "rápido y barato"), m("gpt-5", "el más capaz"), m("gpt-4.1", "anterior")], env: [key("OPENAI")] },
  { id: "openrouter", title: "OpenRouter", hint: "Muchos modelos, una clave", mark: "OR", color: "#9d8df8", local: false, block: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys",
    models: [m("anthropic/claude-sonnet-5-5", "Claude Sonnet"), m("openai/gpt-5", "GPT-5"), m("google/gemini-2.5-pro", "Gemini Pro")], env: [key("OPENROUTER")] },
  { id: "groq", title: "Groq", hint: "Abiertos y muy rápidos", mark: "Gq", color: "#f2766b", local: false, block: "Groq", strict: true, url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys",
    models: [m("openai/gpt-oss-20b", "rápido"), m("openai/gpt-oss-120b", "más capaz")], env: [key("GROQ")] },
  { id: "ollama", title: "Ollama", hint: "Modelos tuyos, sin clave", mark: "Ol", color: "#d9dbe3", local: false, block: "Ollama", url: "http://localhost:11434/v1",
    models: [m("llama3.2", "ligero"), m("qwen3", "general"), m("gpt-oss:20b", "más capaz")], env: [] },
  { id: "custom", title: "Otro servidor", hint: "Compatible con OpenAI", mark: "{ }", color: "#b0a99f", local: false, block: "Custom",
    models: [m("mi-modelo", "tu modelo")], env: [key("CUSTOM_OPENAI"), { name: "CUSTOM_OPENAI_BASE_URL", label: "Dirección del servidor", usual: "http://localhost:8080/v1" }] },
];
export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;
/** The names a new agent gets before it has one of its own. */
export const isDefaultName = (name: string): boolean => PROVIDERS.some((p) => new RegExp(`^${p.title}( \\d+)?$`).test(name)) || /^Claude( \d+)?$/.test(name);
