import { tail, type CheckResult } from "../builtins/check";
import type { AgentError } from "../errors";
import type { AuditEntry } from "./log";

type Protect = (text: string) => Promise<string>;
export type WriteViolations = Extract<AgentError, { code: "WRITE_SCOPE_VIOLATION" }>["violations"];

/** One run of a `verify` command. */
export interface VerifyRun {
  command: string;
  attempt: number;
  result: CheckResult;
  /** The whole output, not cut. */
  output: string;
}

export async function verifyEntry({ command, attempt, result, output }: VerifyRun, protect: Protect, content: boolean): Promise<AuditEntry> {
  return {
    kind: "verify",
    command: await protect(command),
    attempt,
    ok: result.ok,
    exitCode: result.exit_code,
    // protect before cutting: a value cut in two is no longer recognized
    ...(content ? { output: tail(await protect(output)) } : {}),
  };
}

export async function writeRefusalEntry(agent: string, violations: WriteViolations, protect: Protect): Promise<AuditEntry> {
  const refused: WriteViolations = [];
  for (const { path, reason } of violations) refused.push({ path: await protect(path), reason });
  return { kind: "write_refusal", agent, refused };
}
