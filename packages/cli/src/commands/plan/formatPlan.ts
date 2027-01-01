import type {
  PlanAgentStep,
  PlanMcp,
  PlanReport,
  PlanStep,
} from "./program";

/** Renders the static plan for humans. */
export function formatPlan(report: PlanReport): string {
  const lines = [
    `plan: static call graph for flow '${report.flow}'. No agent, check or network call is executed.`,
  ];

  for (const api of report.apis ?? []) {
    const credential = api.credential === undefined ? "" : ` with env(${api.credential})`;
    lines.push(`  api ${api.name}: ${api.method} ${api.destination}${credential}`);
  }

  for (const store of report.stores ?? []) {
    const file = store.path === undefined ? "" : ` in ${store.path}, keeps ${store.keep}`;
    lines.push(`  store ${store.name}: ${store.provider}${file}`);
  }

  for (const server of report.mcp ?? []) lines.push(...renderMcp(server));

  for (const need of report.needs ?? []) {
    lines.push(`  needs env(${need.env}): ${need.field} of ${need.of.kind} ${need.of.name}${need.required ? "" : " (optional)"}`);
  }

  if (report.steps.length === 0) {
    lines.push("  no agent or check calls found.");
    return lines.join("\n");
  }

  for (const step of report.steps) {
    lines.push(...renderStep(step, 1));
  }

  return lines.join("\n");
}

function renderMcp(server: PlanMcp): string[] {
  const credential = server.credential === undefined ? "" : ` with env(${server.credential})`;
  const env = server.env.length === 0 ? "" : ` (env: ${server.env.join(", ")})`;
  const tools = server.tools.map((tool) => (tool.mutates ? `${tool.name} (mut)` : tool.name));
  return [`  mcp ${server.name}: ${server.destination}${credential}${env}`, `    tools: ${tools.join(", ")}`];
}

function renderStep(step: PlanStep, depth: number): string[] {
  const indent = "  ".repeat(depth);

  switch (step.kind) {
    case "agent":
      return [`${indent}${describeAgent(step)}`];
    case "check":
      return [
        `${indent}check ${step.name}${step.command === undefined ? "" : ` (${step.command})`}`,
      ];
    case "api":
      return [`${indent}call ${step.name}`];
    case "mcp":
    case "store":
      return [`${indent}${step.name}`];
    case "publish":
      return [`${indent}publish ${step.name}`];
    case "approve":
      return [`${indent}approve ${JSON.stringify(step.message)}`];
    case "branch": {
      const lines = [`${indent}if (${step.condition})`];
      for (const child of step.then) lines.push(...renderStep(child, depth + 1));
      if (step.else.length > 0) {
        lines.push(`${indent}else`);
        for (const child of step.else) {
          lines.push(...renderStep(child, depth + 1));
        }
      }
      return lines;
    }
    case "loop": {
      const lines = [`${indent}loop (max_rounds: ${step.maxRounds})`];
      for (const child of step.body) lines.push(...renderStep(child, depth + 1));
      return lines;
    }
    case "for": {
      const parallel = step.parallel ? " parallel" : "";
      const lines = [
        `${indent}for ${step.iterator} in ${step.iterable}${parallel}`,
      ];
      for (const child of step.body) lines.push(...renderStep(child, depth + 1));
      return lines;
    }
  }
}

function describeAgent(step: PlanAgentStep): string {
  const parts: string[] = [`agent ${step.agent}`];
  if (step.provider !== undefined) {
    parts.push(`provider=${step.provider}`);
    if (step.model !== undefined) parts.push(`model=${step.model}`);
  } else if (step.runner !== undefined) {
    parts.push(`runner=${step.runner}`);
  }

  if (step.variant === "unsafe") parts.push("unsafe");
  if (step.schema !== undefined) parts.push(`schema=${step.schema}`);
  if (step.reads !== undefined) parts.push(`reads=${step.reads.join(",")}`);

  const prompt =
    step.prompt === null ? "<dynamic>" : preview(step.prompt);
  parts.push(`prompt=${prompt}`);
  return parts.join(" ");
}

function preview(value: string): string {
  const text = value.length > 160 ? `${value.slice(0, 157)}...` : value;
  return JSON.stringify(text);
}
