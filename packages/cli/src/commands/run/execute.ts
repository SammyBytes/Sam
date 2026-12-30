import type { PolicyWatch } from "@sam-lang/analysis";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { generateCode } from "@sam-lang/compiler";
import {
  chunk,
  createProtector,
  openAuditFile,
  createRuntime,
  sensitive,
  sam$distinct,
  sam$unique,
  type ApiCallRecord,
  type Approver,
  type ProtectorTarget,
  defineApi,
  defineMcp,
  defineStore,
  type RuntimeOptions,
  createUsageCollector,
  type EventTap,
  FileReadError,
  runCheck,
  type FlowUsageReport,
} from "@sam-lang/runtime";
import { cleanupEphemeralFile } from "../ephemeral";
import { DryRunCollector, type DryRunReport } from "./dryRun";
import { createDryRunCheck } from "./dryRunCheck";
import type { DryRunOutcomePolicy } from "./dryRunPolicy";
import { createDryRunRuntime } from "./dryRunRuntime";
import type { PreparedProgram } from "./program";

/** Options that change how the prepared program is executed. */
export interface ExecuteProgramOptions {
  /** Record planned agent and check calls without executing them. */
  dryRun?: boolean;
  /** Synthetic outcomes for a dry run. Ignored when `dryRun` is false. */
  dryRunOutcomes?: DryRunOutcomePolicy;
  /** Instrument the program and stream runtime events through this tap. */
  events?: EventTap;
  /** Start no further agent once the run has used this many tokens. */
  tokenLimit?: number;
  /** The operator's `[data] protector`, when the project sets one. */
  dataProtector?: { target: ProtectorTarget; directory: string };
  /** `[audit]` of the project: record this run. */
  auditConfig?: { directory: string; content: boolean };
  /** Answers `approve`; every question is denied without one. */
  approver?: Approver;
  /** Who answers, for the audit record. Defaults to the system user. */
  approverName?: string;
  /** `[approval] required` of the project. */
  requireApproval?: boolean;
  /** Hosts `call` may reach; every host when omitted. */
  apiAllowedHosts?: readonly string[];
  mcpAllowedHosts?: readonly string[];
  /** `[store]` of the project. */
  storePolicy?: RuntimeOptions["storePolicy"];
  /** Fails the run when a `sam.toml` is written while an agent or a check runs. */
  policy?: PolicyWatch;
  /** What happens at `tokenLimit`. */
  onTokenLimit?: "stop" | "warn";
}

/** Result of executing a prepared program, including runtime-owned usage. */
export interface ExecuteOutcome {
  /** Where the run was recorded, and the hash that closes the record. */
  audit?: { file: string; head: string };
  /** Each `call` that was sent, when there was one. */
  apiCalls?: ApiCallRecord[];
  /** Whatever the entry flow returned. */
  result: unknown;
  /** Aggregated token and cost usage for this run. */
  usage: FlowUsageReport;
  /** What a model would see of a value, private data replaced. */
  redact?: (value: unknown) => Promise<unknown>;
  /** Planned effects, present only for a dry run. */
  dryRun?: DryRunReport;
}

/**
 * Compiles the program, executes it in a temporary module and cleans up.
 *
 * @remarks
 * The generated file lives outside the project, so it has no dependency on the
 * caller's `node_modules`. The runtime symbols are injected into `globalThis`
 * for the generated module, which is the `useGlobalRuntime` contract. The
 * injected `createRuntime` shares one usage collector, so the CLI can report
 * every agent call without changing the flow result.
 *
 * In dry-run mode the injected runtime records agent calls and returns
 * schema-shaped mocks, and `runCheck` returns a synthetic success. No runner
 * process, provider request, worktree or publish operation is started.
 *
 * @param program - Parsed program and coerced arguments.
 * @param options - Execution mode.
 * @returns The flow result, aggregated usage and, for dry runs, the plan.
 */
export async function executeProgram(
  program: PreparedProgram,
  options: ExecuteProgramOptions = {},
): Promise<ExecuteOutcome> {
  const tsCode = generateCode(program.ast, {
    useGlobalRuntime: true,
    sourceDir: program.sourceDir,
    instrument: options.events !== undefined,
    mcpLock: program.mcpLock,
  });

  // `tmpdir()` is a symlink on macOS (`/var` -> `/private/var`). Import
  // canonicalizes the path, so writing to the unresolved directory produces a
  // module that Bun cannot find later. Resolve once and use the same path for
  // writing, importing and cleanup.
  const tempFile = join(
    realpathSync(tmpdir()),
    `sam-run-${crypto.randomUUID()}.ts`,
  );
  const baseUsage = createUsageCollector();
  const usageCollector = options.events
    ? options.events.wrapUsage(baseUsage)
    : baseUsage;
  const dryRunCollector = options.dryRun ? new DryRunCollector() : undefined;
  const apiCalls: ApiCallRecord[] = [];
  let runtime: ReturnType<typeof createRuntime> | undefined;

  // opened before anything runs: a run that cannot be recorded does not start
  const audit = options.auditConfig && !options.dryRun ? await openAuditFile(options.auditConfig.directory, options.auditConfig.content) : undefined;

  const createRuntimeWithUsage: typeof createRuntime = (
    agents,
    providers = [],
    runtimeOptions = {},
    capabilities = [],
  ) => {
    runtime = createRuntime(
      agents,
      providers,
      {
        ...runtimeOptions,
        usage: usageCollector,
        tokenLimit: options.tokenLimit,
        onTokenLimit: options.onTokenLimit,
        apiAllowedHosts: options.apiAllowedHosts,
        mcpAllowedHosts: options.mcpAllowedHosts,
        storePolicy: options.storePolicy,
        watchPolicy: options.policy?.during,
        approver: options.approver,
        approverName: options.approverName ?? process.env.USER ?? process.env.USERNAME,
        audit,
        requireApproval: options.requireApproval,
        protector: options.dataProtector === undefined ? undefined : createProtector(options.dataProtector.target, options.dataProtector.directory),
        onApiCall: (record) => apiCalls.push(record),
        // always on stderr, and in the event stream for whoever reads that
        onNotice: (notice) => {
          console.warn(`sam: ${notice.message}`);
          options.events?.emit({ type: "notice", ...notice });
        },
      },
      capabilities,
    );

    const effective = dryRunCollector
      ? createDryRunRuntime(
          runtime,
          agents,
          dryRunCollector,
          usageCollector,
          options.dryRunOutcomes,
          options.requireApproval,
          new Set(capabilities.filter((item) => "approve" in item && item.approve).map((item) => item.name)),
        )
      : runtime;
    return options.events ? options.events.wrapRuntime(effective) : effective;
  };

  const checkRunner = dryRunCollector
    ? createDryRunCheck(dryRunCollector, options.dryRunOutcomes)
    : runCheck;

  const finish = async (found: unknown): Promise<ExecuteOutcome> => {
    // a `check`, or a flow that went on past the agent's error, ends here all the same
    const changed = options.policy?.changed();
    const result = changed
      ? { ok: false, error: { code: "POLICY_CHANGED", message: `${changed} was written while an agent or a check ran. Review it before running again.` } }
      : found;
    await audit?.record({ kind: "end", ok: !isFailed(result) });
    return outcome(result);
  };

  const outcome = (result: unknown): ExecuteOutcome => ({
    result,
    ...(runtime?.redact ? { redact: runtime.redact } : {}),
    ...(audit ? { audit: { file: audit.path, head: audit.head() } } : {}),
    usage: usageCollector.report(),
    ...(apiCalls.length > 0 ? { apiCalls } : {}),
    ...(dryRunCollector ? { dryRun: dryRunCollector.report() } : {}),
  });

  const observedCheck = options.events ? options.events.wrapCheck(checkRunner) : checkRunner;
  // the generated module creates its runtime before a flow can run a check
  const recordedCheck: typeof runCheck = (spec, checkOptions) => {
    const changed = options.policy?.during();
    return runtime!.recordChecks(observedCheck)(spec, checkOptions).finally(() => changed?.());
  };

  try {
    Object.assign(globalThis, {
      z,
      createRuntime: createRuntimeWithUsage,
      chunk,
      defineApi,
      defineMcp,
      defineStore,
      sensitive,
      sam$distinct,
      sam$unique,
      runCheck: recordedCheck,
    });
    await Bun.write(tempFile, tsCode);
    const mod = await import(pathToFileURL(tempFile).href);
    try {
      const result = await mod[program.entryFlow.name](...program.typedArgs);
      return await finish(result);
    } catch (error) {
      if (error instanceof FileReadError) {
        return await finish({
          ok: false,
          error: {
            code: "FILE_READ_ERROR",
            message: error.message,
          },
        });
      }
      await audit?.record({ kind: "end", ok: false });
      throw error;
    }
  } finally {
    runtime?.dispose();
    await cleanupEphemeralFile(tempFile);
  }
}

function isFailed(result: unknown): boolean {
  return typeof result === "object" && result !== null && (result as { ok?: unknown }).ok === false;
}
