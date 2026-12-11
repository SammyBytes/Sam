import type z from "zod";
import type { ProviderAgentConfig } from "../../engine/agents/agentConfig";
import type { ProviderConfig } from "../../engine/provider/providerConfig";
import type { RunnerUsage } from "../../usage/usage";

export interface HttpRequestSpec {
  url: string;
  headers: Record<string, string>;
  body: string | Record<string, unknown> | undefined;
  options?: {
    signal?: AbortSignal;
  };
}

export interface IProviderStrategy {
  buildRequest(
    provider: ProviderConfig,
    agent: ProviderAgentConfig,
    inputPrompt: string,
    schema?: z.ZodTypeAny,
    options?: { signal?: AbortSignal },
  ): HttpRequestSpec;

  extractContent(responseBody: unknown): string | null;

  /**
   * Extracts token usage from a provider response body.
   *
   * @returns Normalized usage, or `undefined` when the endpoint omits it.
   */
  extractUsage?(responseBody: unknown): RunnerUsage | undefined;
}
