import type z from "zod";
import type { ApiDefinition } from "../api/types";
import { verifyEntry, writeRefusalEntry, type VerifyRun, type WriteViolations } from "../audit/entries";
import { fingerprint, type AuditEntry, type AuditLog } from "../audit/log";
import { tail, type CheckResult } from "../builtins/check";
import type { AgentError } from "../errors";
import type { DataGuard } from "../privacy/guard";
import type { Result } from "../result";
import type { AgentConfig } from "./agents/agentConfig";
import { parseAnswer } from "./answer";

/** One agent call, as it has to be remembered. */
export interface AgentCall {
  agent: AgentConfig;
  /** What the model received, already protected. */
  input: string;
  /** Private fields this call was granted. */
  reads?: readonly string[];
  schema?: z.ZodTypeAny;
  result: Result<string, AgentError>;
  durationMs: number;
}

/**
 * Writes the run's audit record. Without an audit log every method does
 * nothing, so no hash is computed for a run that keeps none.
 */
export function createRecorder(audit: AuditLog | undefined, guard: DataGuard, approverName?: string) {
  /** Stored content gets the same protection as what a model receives. */
  const forRecord = async (value: unknown): Promise<string> => {
    const safe = await guard.outbound(typeof value === "string" ? value : (JSON.stringify(value) ?? ""));
    return safe.ok ? safe.value : "[withheld: the data protector failed]";
  };

  /** Marked values that first appear in an answer must be known before it is stored. */
  const learnAnswer = async (schema: z.ZodTypeAny | undefined, answer: string): Promise<void> => {
    if (!schema) return;
    try {
      const parsed = await schema.safeParseAsync(parseAnswer(answer));
      if (parsed.success) guard.echo(schema, guard.restore(parsed.data));
    } catch {
      // not JSON: `use` reports it
    }
  };

  const content = async ({ input, schema, result }: AgentCall) => {
    // protected again: a granted value reached the model, and must not reach the record
    if (!result.ok) return { input: await forRecord(input) };
    await learnAnswer(schema, result.value);
    return { input: await forRecord(input), output: await forRecord(result.value) };
  };

  return {
    async agent(call: AgentCall): Promise<void> {
      if (!audit) return;
      await audit.record({ ...agentEntry(call), ...(audit.content ? await content(call) : {}) });
    },

    async approval(message: string, data: unknown, approved: boolean): Promise<void> {
      await audit?.record({
        kind: "approval",
        // the question can quote the data it asks about
        message: await forRecord(message),
        approved,
        by: approverName,
        dataHash: fingerprint(data),
        ...(audit.content ? { data: await forRecord(data) } : {}),
      });
    },

    /** A call that is about to be made again: an HTTP status, a lost connection or a failed `verify`. */
    async retry(who: { agent: string } | { api: string }, attempt: number, reason: string): Promise<void> {
      if (!audit) return;
      await audit.record({ kind: "retry", ...who, attempt, reason: await forRecord(reason) });
    },

    /** Each model call of an agent that was asked more than once. */
    async attempt(agent: string, attempt: number, input: string, result: Result<string, AgentError>): Promise<void> {
      if (!audit) return;
      await audit.record({
        kind: "attempt",
        agent,
        attempt,
        ok: result.ok,
        ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
        inputHash: fingerprint(input),
        ...(audit.content ? { input: await forRecord(input), ...(result.ok ? { output: await forRecord(result.value) } : {}) } : {}),
      });
    },

    async publish(vcs: string, title: string, body: string, result: Result<{ location: string }, { code: string }>): Promise<void> {
      await audit?.record({
        kind: "publish",
        destination: vcs,
        ok: result.ok,
        ...(result.ok ? { location: result.value.location } : { error: result.error.code }),
        textHash: fingerprint([title, body]),
        ...(audit.content ? { text: await forRecord({ title, body }) } : {}),
      });
    },

    async check(name: string, result: CheckResult, output: string): Promise<void> {
      if (!audit) return;
      await audit.record({
        kind: "check",
        name,
        ok: result.ok,
        exitCode: result.exit_code,
        // protect before cutting: a value cut in two is no longer recognized
        ...(audit.content ? { output: tail(await forRecord(output)) } : {}),
      });
    },

    async verify(run: VerifyRun): Promise<void> {
      if (!audit) return;
      await audit.record(await verifyEntry(run, forRecord, audit.content));
    },

    async writeRefusal(agent: string, violations: WriteViolations): Promise<void> {
      if (!audit) return;
      await audit.record(await writeRefusalEntry(agent, violations, forRecord));
    },

    async mcp(server: string, tool: string, args: unknown, result: Result<unknown, { code: string }>, agent?: string): Promise<void> {
      await audit?.record({
        kind: "mcp",
        ...(agent ? { agent } : {}),
        server,
        tool,
        ok: result.ok,
        ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
        inputHash: fingerprint(args),
        ...(audit.content ? { input: await forRecord(args) } : {}),
      });
    },

    async api(api: ApiDefinition, args: unknown, result: Result<unknown, { code: string }>): Promise<void> {
      await audit?.record({
        kind: "api",
        api: api.name,
        method: api.method,
        ok: result.ok,
        ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
        inputHash: fingerprint(args),
        ...(audit.content ? { input: await forRecord(args) } : {}),
      });
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;

/** Who ran, with what reach, and the hashes of what went in and out. */
function agentEntry({ agent, input, reads, result, durationMs }: AgentCall): AuditEntry {
  const local = "runner" in agent ? agent : undefined;
  return {
    kind: "agent",
    agent: agent.name,
    model: agent.model,
    ...(local ? { runner: local.runner, permissionMode: local.permissionMode, allowedTools: local.allowedTools } : { provider: (agent as { provider: string }).provider }),
    ok: result.ok,
    ...(result.ok ? { outputHash: fingerprint(result.value) } : { error: result.error.code }),
    inputHash: fingerprint(input),
    ...(reads ? { reads } : {}),
    durationMs,
  };
}
