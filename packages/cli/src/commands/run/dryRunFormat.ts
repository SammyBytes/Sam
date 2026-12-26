import type { DryRunReport, DryRunRequest } from "./dryRun";

/**
 * Formats a dry-run plan for humans.
 *
 * @remarks
 * Only forced failures are labeled; a plan where everything passes stays
 * terse. Prompts are truncated so a long diff does not flood the terminal.
 *
 * @param report - Requests captured during the run.
 * @returns Multi-line text.
 */
export function formatDryRunReport(report: DryRunReport): string {
  const lines = ["dry-run: no agent, check or network call was executed."];

  if (report.requests.length === 0) {
    lines.push("  no agent or check calls were planned.");
    return lines.join("\n");
  }

  for (const request of report.requests) {
    lines.push(`  ${describe(request)}`);
  }

  return lines.join("\n");
}

function describe(request: DryRunRequest): string {
  const outcome = "outcome" in request && request.outcome === "fail" ? " outcome=fail" : "";

  if (request.kind === "check") {
    const name = request.name === undefined ? "" : ` ${request.name}`;
    return `check${name} ${JSON.stringify(request.command)} cwd=${request.cwd} timeout=${request.timeoutMs}ms${outcome}`;
  }

  if (request.kind === "publish") {
    return `publish ${request.vcs} title=${preview(request.title)}`;
  }

  if (request.kind === "approve") {
    return `approve ${JSON.stringify(request.message)}${outcome}`;
  }

  if (request.kind === "mcp") return `tool ${request.tool}${outcome}`;
  if (request.kind === "api") {
    return `call ${request.api} ${request.method} ${request.path}${outcome}`;
  }

  const target = request.provider
    ? `provider=${request.provider} model=${request.model}`
    : `runner=${request.runner}`;
  const schema = request.schema ? " schema" : "";
  return `agent ${request.agent} (${target})${schema} prompt=${preview(request.prompt)}${outcome}`;
}

function preview(value: string): string {
  const text = value.length > 160 ? `${value.slice(0, 157)}...` : value;
  return JSON.stringify(text);
}
