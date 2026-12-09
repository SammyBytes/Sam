/**
 * Wire protocols an HTTP `provider` can declare.
 *
 * @remarks
 * `openai-compatible` covers Groq, OpenRouter, OpenAI, Ollama and most local
 * servers. `anthropic` is reserved for the native Messages API.
 */
export const ProviderProtocol = {
  OPENAI: "openai-compatible",
  ANTHROPIC: "anthropic",
} as const;

/** A value from {@link ProviderProtocol}. */
export type ProviderProtocolKind =
  (typeof ProviderProtocol)[keyof typeof ProviderProtocol];
