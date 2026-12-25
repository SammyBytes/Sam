import type { ApiCallRecord } from "@sam-lang/runtime";
import type {
  AgentUsageReport,
  FlowUsageReport,
  RunnerUsage,
} from "@sam-lang/runtime";
import { ExitCode, exitCodeForError } from "../../exitCodes";
import type { DryRunReport } from "./dryRun";

/** A failed `Result` as produced by the runtime. */
function isFailedResult(
  value: unknown,
): value is { ok: false; error: { code?: unknown } } {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok: unknown }).ok === false &&
    "error" in value &&
    typeof (value as { error: unknown }).error === "object" &&
    (value as { error: unknown }).error !== null
  );
}

/** Reads a stable error code, if the failed result carries one. */
function errorCode(error: { code?: unknown }): string | undefined {
  return typeof error.code === "string" ? error.code : undefined;
}

/** Reads the bounded-loop stop reason when the flow returned one. */
function stopReasonOf(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null) return undefined;
  const reason = (result as { stop_reason?: unknown }).stop_reason;
  return typeof reason === "string" ? reason : undefined;
}

/** Outcome of a flow result, as `sam run` classifies it. */
export interface ResultSummary {
  ok: boolean;
  /** Process exit code for this result (`0` when it did not fail). */
  exitCode: number;
  /** Stable error code and message of a failed result. */
  error?: { code?: string; message?: string };
  stopReason?: string;
}

/**
 * Classifies a flow result without printing anything.
 *
 * @remarks
 * Shares its rules with {@link reportResult}, so `--events` reports the same
 * exit code the plain command would set.
 */
export function summarizeResult(result: unknown): ResultSummary {
  const stopReason = stopReasonOf(result);
  if (!isFailedResult(result)) {
    return {
      ok: true,
      exitCode: ExitCode.Success,
      ...(stopReason === undefined ? {} : { stopReason }),
    };
  }
  const code = errorCode(result.error);
  const message = (result.error as { message?: unknown }).message;
  return {
    ok: false,
    exitCode: code ? exitCodeForError(code) : ExitCode.Internal,
    error: {
      ...(code === undefined ? {} : { code }),
      ...(typeof message === "string" ? { message } : {}),
    },
    ...(stopReason === undefined ? {} : { stopReason }),
  };
}

/** Options that control how `sam run` prints its result. */
export interface ReportOptions {
  /** Aggregated usage for the run. Omitted when the host did not collect any. */
  usage?: FlowUsageReport;
  /** Print a human summary to stderr. */
  report?: boolean;
  /** Print the run envelope as one JSON object on stdout. */
  json?: boolean;
  /** Planned effects captured by `--dry-run`. */
  dryRun?: DryRunReport;
  /** `call`s that were sent. */
  apiCalls?: ApiCallRecord[];
  /** Where the run was recorded. */
  audit?: { file: string; head: string };
}

/**
 * Prints a flow result using the CLI contract.
 *
 * @remarks
 * - A failed `Result` prints its error as JSON and sets the documented exit
 *   code for its category.
 * - A string prints raw, so it can be piped.
 * - Any other value prints indented JSON.
 * - `--json` wraps the result, usage, error, stop reason and dry-run plan in
 *   one object.
 * - `--report` writes the usage summary to stderr, keeping stdout clean.
 *
 * @param result - Value returned by the entry flow.
 * @param options - Usage and presentation flags.
 */
export function reportResult(
  result: unknown,
  options: ReportOptions = {},
): void {
  const failed = isFailedResult(result);
  const code = failed ? errorCode(result.error) : undefined;
  const exitCode = code ? exitCodeForError(code) : ExitCode.Internal;
  const stopReason = stopReasonOf(result);

  if (options.json) {
    const envelope = {
      result,
      usage: options.usage ?? null,
      ...(failed ? { error: result.error } : {}),
      ...(stopReason === undefined ? {} : { stop_reason: stopReason }),
      ...(options.dryRun ? { dry_run: options.dryRun } : {}),
      ...(options.apiCalls ? { api_calls: options.apiCalls } : {}),
      ...(options.audit ? { audit: options.audit } : {}),
    };
    console.log(JSON.stringify(envelope, null, 2));
    if (failed) process.exitCode = exitCode;
    return;
  }

  if (failed) {
    console.error(JSON.stringify(result.error, null, 2));
    process.exitCode = exitCode;
  } else if (typeof result === "string") {
    console.log(result);
  } else if (result !== undefined) {
    console.log(JSON.stringify(result, null, 2));
  }

  if (options.report && options.usage) {
    console.error(formatUsageReport(options.usage));
  }
}

/** Formats a full usage report for humans. */
export function formatUsageReport(report: FlowUsageReport): string {
  const lines = [
    `usage: ${formatTokens(totalOf(report.totals))} tokens · ${formatCost(report.totals.costUsd)}`,
  ];

  for (const agent of report.agents) {
    lines.push(formatAgentUsage(agent));
  }

  return lines.join("\n");
}

function formatAgentUsage(agent: AgentUsageReport): string {
  const usage = agent.usage;
  const cached =
    usage.cacheReadTokens > 0
      ? ` (${formatTokens(usage.cacheReadTokens)} cached)`
      : "";
  const estimated = usage.source === "estimated" ? " (estimated)" : "";
  const name = agent.agent.length >= 10 ? agent.agent : agent.agent.padEnd(10);

  return `  ${name} ${formatTokens(usage.inputTokens)} in${cached} · ${formatTokens(usage.outputTokens)} out · ${formatCost(usage.costUsd)}${estimated}`;
}

function totalOf(usage: RunnerUsage): number {
  return (
    usage.inputTokens +
    usage.outputTokens +
    usage.cacheReadTokens +
    usage.cacheWriteTokens +
    usage.reasoningTokens
  );
}

function formatTokens(value: number): string {
  return value.toLocaleString("en-US");
}

function formatCost(value: number | null): string {
  if (value === null) return "cost unknown";
  if (value === 0) return "$0";
  const fixed = value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  if (fixed !== "0") return `$${fixed}`;
  return `$${value.toPrecision(2)}`;
}
