import type { AgentError } from "../errors";
import { totalTokens, type UsageCollector } from "../usage/usage";
import type { AgentConfig } from "./agents/agentConfig";

/** Something a person should know about a token limit. */
export interface TokenNotice {
  /** `near` 80%, `reached`, `handover` to another agent, `over`: called although the limit is used up. */
  kind: "near" | "reached" | "handover" | "over";
  /** The agent the limit belongs to; absent for the run's own limit. */
  agent?: string;
  /** The agent that takes the call, on `handover`. */
  to?: string;
  used: number;
  limit: number;
  message: string;
}

interface Options {
  agents: Map<string, AgentConfig>;
  usage: UsageCollector;
  limit?: number;
  onLimit?: "stop" | "warn";
  notify: (notice: TokenNotice) => void;
}

type Turn = { ok: true; agent: AgentConfig } | { ok: false; error: AgentError };

/** How close to a limit is worth saying. */
const NEAR = 0.8;

/**
 * Who makes each call, from what has been spent: the same spend always gives the same answer.
 *
 * @remarks
 * Spend is only known once a call ends, so the call that crosses a limit finishes, and calls running side by side are
 * not stopped. A fallback takes the original's system prompt when it declares none: it does the same job.
 */
export function createTokenBudget({ agents, usage, limit, onLimit = "stop", notify }: Options) {
  const said = new Set<string>();
  const usedBy = (name: string): number => {
    const own = usage.report().agents.find((entry) => entry.agent === name);
    return own ? totalTokens(own.usage) : 0;
  };
  const runUsed = (): number => totalTokens(usage.report().totals);
  const subject = (agent?: string) => (agent ? `agent '${agent}'` : "the run");

  /** Each threshold is told once. */
  const watch = (agent: string | undefined, used: number, max: number): void => {
    const kind = used >= max ? "reached" : used >= max * NEAR ? "near" : undefined;
    if (!kind || said.has(`${kind} ${agent ?? ""}`)) return;
    said.add(`${kind} ${agent ?? ""}`);
    const what = kind === "near" ? "is close to" : "has reached";
    notify({ kind, agent, used, limit: max, message: `${subject(agent)} ${what} its token limit: ${used} of ${max}.` });
  };

  const refuse = (agentName: string, max: number, used: number, why: string): Turn => ({
    ok: false,
    error: { code: "TOKEN_LIMIT_REACHED", agentName, limit: max, used, retryable: false, message: `Agent '${agentName}' was not started: ${why}` },
  });

  return {
    before(asked: AgentConfig): Turn {
      if (limit !== undefined) {
        const used = runUsed();
        if (used >= limit) {
          if (onLimit !== "warn") return refuse(asked.name, limit, used, `the run has used ${used} tokens and its limit is ${limit}.`);
          notify({ kind: "over", used, limit, message: `the run is past its token limit (${used} of ${limit}) and goes on, as asked: calling '${asked.name}'.` });
        }
      }
      let agent = asked;
      // the compiler refuses cycles; `seen` keeps a hand-written config from looping
      const seen = new Set<string>();
      while (agent.tokenLimit !== undefined && usedBy(agent.name) >= agent.tokenLimit) {
        const used = usedBy(agent.name);
        const max = agent.tokenLimit;
        seen.add(agent.name);
        const next = agent.fallback === undefined ? undefined : agents.get(agent.fallback);
        if (!next || seen.has(next.name)) {
          if (agent.onTokenLimit === "warn") {
            notify({ kind: "over", agent: agent.name, used, limit: max, message: `agent '${agent.name}' is past its token limit (${used} of ${max}) and goes on, as it says.` });
            break;
          }
          return refuse(asked.name, max, used, `'${agent.name}' has used ${used} of its ${max} tokens${seen.size > 1 ? " and no other agent is left to take over" : ""}.`);
        }
        notify({ kind: "handover", agent: agent.name, to: next.name, used, limit: max, message: `agent '${agent.name}' used its ${max} tokens: '${next.name}' takes this call.` });
        agent = { ...next, systemPrompt: next.systemPrompt ?? asked.systemPrompt };
      }
      return { ok: true, agent };
    },

    after(agent: AgentConfig): void {
      if (agent.tokenLimit !== undefined) watch(agent.name, usedBy(agent.name), agent.tokenLimit);
      if (limit !== undefined) watch(undefined, runUsed(), limit);
    },
  };
}
