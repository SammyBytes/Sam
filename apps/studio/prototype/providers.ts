// Who can do a step: every runner and HTTP provider Sam supports, with what each one needs to work.

export type ProviderId = "claude" | "opencode" | "openai" | "openrouter" | "groq" | "ollama" | "custom";
/** A variable Sam reads with env("NAME"). `usual` is the value most people want. */
export type Var = { name: string; label: string; secret?: boolean; optional?: boolean; usual?: string };
export type Provider = {
  id: ProviderId; title: string; hint: string; icon: string;
  /** A `runner:` on this machine; otherwise an HTTP `provider`. */
  local: boolean;
  /** The address of its API, written in the `.sb`; `custom` reads it from a variable instead. */
  url?: string;
  /** The `.sb` name of the provider block. */
  block: string;
  models: string[];
  env: Var[];
  strict?: boolean;
};

const CLOUD = "M7 18h10a4 4 0 00.7-7.9A6 6 0 006 9.5 4.3 4.3 0 007 18z";
const TERMINAL = "M4 6h16v12H4zM7 10l3 2.5L7 15M13 15h4";
const http = (id: ProviderId, title: string, block: string, hint: string, models: string[], url: string, key = true, strict = false): Provider => {
  const prefix = id === "custom" ? "CUSTOM_OPENAI" : id.toUpperCase();
  return {
    id, title, hint, block, models, strict, local: false, icon: CLOUD, url: id === "custom" ? undefined : url,
    env: [
      ...(key ? [{ name: `${prefix}_API_KEY`, label: "Clave", secret: true }] : []),
      ...(id === "custom" ? [{ name: `${prefix}_BASE_URL`, label: "Dirección", usual: url }] : []),
      { name: `${prefix}_MODEL`, label: "Modelo (si prefieres elegirlo aquí)", optional: true, usual: models[0] },
    ],
  };
};

export const PROVIDERS: Provider[] = [
  { id: "claude", title: "Claude", hint: "Anthropic, con Claude Code en tu equipo", icon: "M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4", local: true, block: "", models: ["sonnet", "haiku", "opus"], env: [{ name: "ANTHROPIC_API_KEY", label: "Clave (solo si no usas tu sesión de Claude Code)", secret: true, optional: true }] },
  { id: "opencode", title: "OpenCode", hint: "El agente OpenCode en tu equipo", icon: TERMINAL, local: true, block: "", models: ["default"], env: [] },
  http("openai", "OpenAI", "OpenAI", "GPT, por su API", ["gpt-5-mini", "gpt-5", "gpt-4.1"], "https://api.openai.com/v1", true, true),
  http("openrouter", "OpenRouter", "OpenRouter", "Muchos modelos con una clave", ["anthropic/claude-sonnet-5-5", "openai/gpt-5", "google/gemini-2.5-pro"], "https://openrouter.ai/api/v1"),
  http("groq", "Groq", "Groq", "Modelos abiertos, muy rápidos", ["openai/gpt-oss-20b", "openai/gpt-oss-120b"], "https://api.groq.com/openai/v1", true, true),
  http("ollama", "Ollama", "Ollama", "Modelos en tu equipo, sin clave", ["llama3.2", "qwen3", "gpt-oss:20b"], "http://localhost:11434/v1", false),
  http("custom", "Otro compatible", "Custom", "Cualquier servidor con la API de OpenAI", ["mi-modelo"], "http://localhost:8080/v1"),
];
export const providerOf = (id: ProviderId): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]!;
/** The names a new agent gets before it has one of its own. */
export const isDefaultName = (name: string): boolean => PROVIDERS.some((p) => new RegExp(`^${p.title}( \\d+)?$`).test(name));
