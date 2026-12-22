// The kinds of agent node: one for every runner and HTTP provider Sam supports, with what each needs to work.

export type ProviderId = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "custom";
/** A variable Sam reads with env("NAME"). `usual` is the value most people want. */
export type Var = { name: string; label: string; secret?: boolean; optional?: boolean; usual?: string };
export type Model = { id: string; label: string; short: string };
export type Provider = {
  id: ProviderId; title: string; hint: string;
  /** Its own drawing and colour, so agents are told apart at a glance. */
  glyph: string; color: string;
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
  { id: "claude", title: "Anthropic", hint: "Puede cambiar tus archivos", glyph: "M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9", color: "#e8956a", local: true, block: "", keys: "https://console.anthropic.com/settings/keys",
    models: [m("sonnet", "equilibrado", "Sonnet"), m("haiku", "rápido", "Haiku"), m("opus", "el mejor", "Opus")], env: [{ ...key("ANTHROPIC"), optional: true }] },
  { id: "opencode", title: "OpenCode", hint: "En tu equipo, solo responde", glyph: "M8 6l-5 6 5 6M16 6l5 6-5 6", color: "#53c4e0", local: true, block: "", models: [m("default", "el que ya usas", "el tuyo")], env: [] },
  { id: "openai", title: "OpenAI", hint: "Los GPT, por internet", glyph: "M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9zM12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z", color: "#4cc38a", local: false, block: "OpenAI", strict: true, url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys",
    models: [m("gpt-5-mini", "rápido", "5 mini"), m("gpt-5", "el mejor", "GPT-5"), m("gpt-4.1", "anterior", "4.1")], env: [key("OPENAI")] },
  { id: "openrouter", title: "OpenRouter", hint: "Muchos modelos, una clave", glyph: "M3 12h6c4 0 4-6 9-6M9 12c4 0 4 6 9 6M16 3l4 3-4 3M16 15l4 3-4 3", color: "#9d8df8", local: false, block: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys",
    models: [m("anthropic/claude-sonnet-5-5", "equilibrado", "Sonnet"), m("openai/gpt-5", "el mejor", "GPT-5"), m("google/gemini-2.5-pro", "de Google", "Gemini")], env: [key("OPENROUTER")] },
  { id: "groq", title: "Groq", hint: "Contesta muy rápido", glyph: "M13 2L4 14h7l-1 8 9-12h-7z", color: "#f2766b", local: false, block: "Groq", strict: true, url: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys",
    models: [m("openai/gpt-oss-20b", "rápido", "20b"), m("openai/gpt-oss-120b", "el mejor", "120b")], env: [key("GROQ")] },
  { id: "ollama", title: "Ollama", hint: "Gratis, en tu equipo", glyph: "M8 10V4m8 6V4M6 20v-6a6 6 0 0112 0v6M10 15h.01M14 15h.01", color: "#d9dbe3", local: false, block: "Ollama", url: "http://localhost:11434/v1",
    models: [m("llama3.2", "ligero", "Llama"), m("qwen3", "equilibrado", "Qwen"), m("gpt-oss:20b", "el mejor", "gpt-oss")], env: [] },
  { id: "custom", title: "Propio", hint: "Tu servidor, tipo OpenAI", glyph: "M5 4h14v6H5zM5 14h14v6H5zM8 7h.01M8 17h.01", color: "#b0a99f", local: false, block: "Custom",
    models: [m("mi-modelo", "tu modelo", "tu modelo")], env: [key("CUSTOM_OPENAI"), { name: "CUSTOM_OPENAI_BASE_URL", label: "Dirección del servidor", usual: "http://localhost:8080/v1" }] },
];
export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;
/** The names a new agent gets before it has one of its own. */
export const isDefaultName = (name: string): boolean => [...PROVIDERS.map((p) => p.title), "Claude", "Otro servidor", "Tu servidor"].some((t) => new RegExp(`^(Agente )?${t}( \\d+)?$`).test(name));
