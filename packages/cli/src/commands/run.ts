import { defineCommand } from "citty";
import { resolve } from "node:path";
import {
  createEventTap,
  EVENTS_SCHEMA_VERSION,
  type RuntimeEvent,
} from "@sam-lang/runtime";
import { ExitCode } from "../exitCodes";
import { extractFlowArgs } from "./run/args";
import { formatDryRunReport } from "./run/dryRunFormat";
import {
  InvalidDryRunOutcomeError,
  parseOutcomeSelector,
  validatePolicyNames,
  type DryRunOutcomePolicy,
} from "./run/dryRunPolicy";
import { loadAllowedHosts, loadApprovalRequired, loadAuditConfig, loadDataProtector, loadMetricsDirectory, loadStoreConfig, watchPolicy } from "@sam-lang/analysis";
import { approvalChannel } from "./run/approvalChannel";
import { terminalApprover } from "./run/approver";
import { executeProgram } from "./run/execute";
import { MissingSourceFileError, readPipedStdin, readSource } from "./run/input";
import { startMetrics } from "./run/metrics";
import { formatUsageReport, reportResult, summarizeResult } from "./run/output";
import {
  declaredNames,
  InvalidFlowArgsError,
  prepareProgram,
} from "./run/program";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function readArgsFromStdin(channel?: ReturnType<typeof approvalChannel>): Promise<string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse((channel ? ((await channel.nextLine()) ?? "") : await Bun.stdin.text()));
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
    failUsage("--args-stdin expects a JSON array of strings on stdin.");
  }
  return parsed as string[];
}

function failUsage(message: string): never {
  console.error(message);
  process.exit(ExitCode.Usage);
}

/**
 * Parses `--dry-run-check` and `--dry-run-agent`.
 *
 * @remarks
 * Selection flags are only meaningful together with `--dry-run`; accepting
 * them silently without it would suggest an effect that never happens.
 */
function readDryRunOutcomes(args: {
  dryRun?: boolean;
  dryRunCheck?: string;
  dryRunAgent?: string;
  dryRunApi?: string;
  dryRunApprove?: string;
}): DryRunOutcomePolicy | undefined {
  if (args.dryRunCheck === undefined && args.dryRunAgent === undefined && args.dryRunApi === undefined && args.dryRunApprove === undefined) {
    return undefined;
  }
  if (!args.dryRun) {
    failUsage("The --dry-run-* flags require --dry-run.");
  }

  try {
    return {
      checks: parseOutcomeSelector(args.dryRunCheck, "--dry-run-check"),
      agents: parseOutcomeSelector(args.dryRunAgent, "--dry-run-agent"),
      apis: parseOutcomeSelector(args.dryRunApi, "--dry-run-api"),
      approvals: parseOutcomeSelector(args.dryRunApprove, "--dry-run-approve"),
    };
  } catch (error) {
    if (error instanceof InvalidDryRunOutcomeError) failUsage(error.message);
    throw error;
  }
}

export default defineCommand({
  meta: {
    name: "run",
    description: "Compile and execute a .sb file directly",
  },
  args: {
    file: {
      type: "positional",
      description: "Path to the .sb source file",
      required: true,
    },
    flow: {
      type: "string",
      alias: "f",
      description: "Specific public flow name to execute",
    },
    report: {
      type: "boolean",
      description: "Print token and cost usage to stderr",
    },
    json: {
      type: "boolean",
      description: "Print the flow result and usage as one JSON object",
    },
    dryRun: {
      type: "boolean",
      description: "Print planned agent and check calls without executing them",
    },
    tokenLimit: {
      type: "string",
      description: "Start no further agent once the run has used this many tokens",
    },
    onTokenLimit: {
      type: "string",
      description: "At --token-limit: stop (default) or warn and go on",
    },
    events: {
      type: "boolean",
      description:
        "Stream run events as NDJSON on stdout (the result goes in run:end)",
    },
    reveal: {
      type: "boolean",
      description: "With --events-verbose, keep private values instead of the placeholders a model sees",
    },
    eventsVerbose: {
      type: "boolean",
      description:
        "Like --events, but events also carry prompts, outputs and the result",
    },
    stdin: {
      type: "boolean",
      default: true,
      description:
        "Read the flow input from piped stdin when no arguments are given (--no-stdin: never)",
    },
    argsStdin: {
      type: "boolean",
      description: "Read the flow arguments from stdin as a JSON array of strings, keeping them out of the process list",
    },
    approveStdin: {
      type: "boolean",
      description: "For hosts: write `approve` questions to stdout and read the answers from stdin",
    },
    dryRunCheck: {
      type: "string",
      description:
        "Synthetic check outcome: pass, fail, or comma-separated Name:outcome entries",
    },
    dryRunAgent: {
      type: "string",
      description:
        "Synthetic agent outcome: pass, fail, or comma-separated Name:outcome entries",
    },
    dryRunApprove: {
      type: "string",
      description: "Answer of `approve` in a dry run: pass or fail",
    },
    dryRunApi: {
      type: "string",
      description: "Outcome of `api` calls in a dry run: pass, fail or Name:outcome",
    },
  },
  async run({ args, rawArgs }) {
    const sourcePath = resolve(args.file);

    const dryRunOutcomes = readDryRunOutcomes(args);
    const tokenLimit = args.tokenLimit === undefined ? undefined : Number(args.tokenLimit);
    if (tokenLimit !== undefined && !(Number.isInteger(tokenLimit) && tokenLimit > 0)) {
      failUsage("--token-limit needs a whole number of tokens above zero.");
    }
    const onTokenLimit = args.onTokenLimit;
    if (onTokenLimit !== undefined && (tokenLimit === undefined || (onTokenLimit !== "stop" && onTokenLimit !== "warn"))) {
      failUsage("--on-token-limit is 'stop' or 'warn', and goes with --token-limit.");
    }

    let source: string;
    try {
      source = await readSource(sourcePath, args.file);
    } catch (error) {
      if (error instanceof MissingSourceFileError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      console.error(errorMessage(error));
      process.exit(ExitCode.Internal);
    }

    // with --approve-stdin, stdin is a conversation: the arguments are its first line
    const channel = args.approveStdin ? approvalChannel(Bun.stdin.stream(), (line) => process.stdout.write(`${line}\n`)) : undefined;
    const flowArgs = args.argsStdin ? await readArgsFromStdin(channel) : extractFlowArgs(rawArgs, args.file);
    const stdinText = args.argsStdin || channel ? undefined : await readPipedStdin(flowArgs, args.stdin !== false);

    let program: ReturnType<typeof prepareProgram>;
    try {
      program = prepareProgram(
        source,
        sourcePath,
        args.flow,
        flowArgs,
        stdinText,
      );
    } catch (error) {
      if (error instanceof InvalidFlowArgsError) {
        console.error(error.message);
        process.exit(ExitCode.Usage);
      }
      console.error(errorMessage(error));
      process.exit(ExitCode.Compile);
    }

    if (dryRunOutcomes) {
      try {
        validatePolicyNames(dryRunOutcomes, declaredNames(program.ast));
      } catch (error) {
        if (error instanceof InvalidDryRunOutcomeError) failUsage(error.message);
        throw error;
      }
    }

    let apiAllowedHosts: readonly string[] | undefined;
    let mcpAllowedHosts: readonly string[] | undefined;
    let dataProtector: Awaited<ReturnType<typeof loadDataProtector>>;
    let requireApproval = false;
    let storePolicy: Awaited<ReturnType<typeof loadStoreConfig>>;
    let auditConfig: Awaited<ReturnType<typeof loadAuditConfig>>;
    let metricsDirectory: string | undefined;
    try {
      metricsDirectory = await loadMetricsDirectory(program.sourceDir);
      apiAllowedHosts = await loadAllowedHosts(program.sourceDir);
      mcpAllowedHosts = await loadAllowedHosts(program.sourceDir, "mcp");
      dataProtector = await loadDataProtector(program.sourceDir);
      requireApproval = await loadApprovalRequired(program.sourceDir);
      storePolicy = await loadStoreConfig(program.sourceDir);
      auditConfig = await loadAuditConfig(program.sourceDir);
    } catch (error) {
      failUsage(errorMessage(error));
    }

    const streamEvents = args.events === true || args.eventsVerbose === true;
    if (streamEvents && args.json) {
      failUsage(
        "--events and --json both write to stdout; choose one.",
      );
    }

    // a dry run does nothing worth measuring
    const metrics = metricsDirectory && !args.dryRun ? startMetrics(program, source, sourcePath, metricsDirectory) : undefined;
    const tap = streamEvents || metrics
      ? createEventTap(
          (event: RuntimeEvent) => {
            metrics?.observe(event);
            if (streamEvents) process.stdout.write(`${JSON.stringify(event)}\n`);
          },
          { verbose: args.eventsVerbose === true, reveal: args.reveal === true },
        )
      : undefined;
    tap?.emit({
      type: "run:start",
      schema: EVENTS_SCHEMA_VERSION,
      flow: program.entryFlow.name,
      dry_run: args.dryRun === true,
    });

    let outcome: Awaited<ReturnType<typeof executeProgram>>;
    try {
      outcome = await executeProgram(program, {
        dryRun: args.dryRun,
        dryRunOutcomes,
        apiAllowedHosts,
        mcpAllowedHosts,
        storePolicy,
        policy: watchPolicy(program.sourceDir),
        dataProtector,
        requireApproval,
        auditConfig,
        approver: channel?.approver ?? terminalApprover(),
        approverName: channel ? "approval-channel" : undefined,
        events: tap,
        tokenLimit,
        onTokenLimit: onTokenLimit as "stop" | "warn" | undefined,
      });
    } catch (error) {
      await metrics?.save({ ok: false, error: "INTERNAL" });
      tap?.emit({
        type: "run:end",
        ok: false,
        exit_code: ExitCode.Internal,
        error: { code: "INTERNAL", message: errorMessage(error) },
        usage: null,
      });
      throw error;
    } finally {
      channel?.close();
    }

    const summary = summarizeResult(outcome.result);
    await metrics?.save({ ok: summary.ok, error: summary.error?.code });

    if (streamEvents && tap) {
      tap.emit({
        type: "run:end",
        ok: summary.ok,
        exit_code: summary.exitCode,
        ...(summary.error ? { error: summary.error } : {}),
        ...(summary.stopReason ? { stop_reason: summary.stopReason } : {}),
        usage: outcome.usage,
        ...(tap.verbose ? { result: args.reveal || !outcome.redact ? outcome.result : await outcome.redact(outcome.result) } : {}),
      });
      if (!summary.ok) process.exitCode = summary.exitCode;
      if (args.report) console.error(formatUsageReport(outcome.usage));
      return;
    }

    if (args.dryRun && !args.json && outcome.dryRun) {
      console.error(formatDryRunReport(outcome.dryRun));
    }

    reportResult(outcome.result, {
      usage: outcome.usage,
      report: args.report,
      json: args.json,
      dryRun: outcome.dryRun,
      apiCalls: outcome.apiCalls,
      audit: outcome.audit,
    });
  },
});
