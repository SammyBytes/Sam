import type { IAgentStrategy } from "../strategies/agent/agentStrategy";
import { AntigravityStrategy } from "../strategies/agent/antigravityStrategy";
import { ClaudeStrategy } from "../strategies/agent/claudeStrategy";
import { MockStrategy } from "../strategies/agent/mockStrategy";
import { OpenCodeStrategy } from "../strategies/agent/opencodeStrategy";
import { OpenAICompatibleStrategy } from "../strategies/provider/openaiCompatibleStrategy";
import type { IProviderStrategy } from "../strategies/provider/providerStrategy";

/** The one place that knows which adapters exist. */
export const runnerAdapters: ReadonlyMap<string, IAgentStrategy> = new Map<string, IAgentStrategy>([
  ["mock", new MockStrategy()],
  ["opencode", new OpenCodeStrategy()],
  ["claude", new ClaudeStrategy()],
  ["antigravity", new AntigravityStrategy()],
]);

export const providerAdapters: ReadonlyMap<string, IProviderStrategy> = new Map<string, IProviderStrategy>([
  ["openai-compatible", new OpenAICompatibleStrategy()],
]);
