import type { CheckNode } from "../../parser/ast";

/** Variable that holds a check declaration in the generated module. */
export function checkVariableName(name: string): string {
  return `check$${name}`;
}

/**
 * Emits the plain-data descriptor for a `check` declaration.
 *
 * @remarks
 * The command is data until a flow invokes it, so the module never runs it at
 * import time.
 */
export function generateCheck(node: CheckNode): string {
  const spec = {
    name: node.name,
    command: node.command,
    cwd: node.cwd,
    timeoutMs: node.timeoutMs,
  };
  return `const ${checkVariableName(node.name)} = ${JSON.stringify(spec)};`;
}
