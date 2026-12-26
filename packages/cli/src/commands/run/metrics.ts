import { appendMetrics, createMetricsCollector, type RuntimeEvent } from "@sam-lang/runtime";
import { dirname, relative } from "node:path";
import type { PreparedProgram } from "./program";

/** Each agent's runner or provider and model, as declared. */
function declaredAgents(program: PreparedProgram) {
  const agents = new Map<string, { runner?: string; model?: string }>();
  for (const node of program.ast.body) {
    if (node.type !== "AgentDeclaration") continue;
    const text = (name: string) => {
      const value = node.properties.find((property) => property.name === name)?.value.value;
      return typeof value === "string" ? value : undefined;
    };
    agents.set(node.name, { runner: text("runner") ?? text("provider"), model: text("model") });
  }
  return agents;
}

/** Measures one run for `[metrics]`. Failing to write warns: the run already happened. */
export function startMetrics(program: PreparedProgram, source: string, sourcePath: string, directory: string) {
  const collector = createMetricsCollector({
    flow: program.entryFlow.name,
    // relative to the project, which holds `.sam/metrics`
    file: relative(dirname(dirname(directory)), sourcePath),
    source,
    agents: declaredAgents(program),
  });
  return {
    observe: (event: RuntimeEvent) => collector.observe(event),
    async save(outcome: { ok: boolean; error?: string }): Promise<void> {
      try {
        await appendMetrics(directory, collector.finish(outcome));
      } catch (error) {
        console.warn(`sam: metrics were not saved: ${error instanceof Error ? error.message : String(error)}`);
      }
    },
  };
}
