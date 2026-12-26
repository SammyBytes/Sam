import type { Diagnostic } from "@sam-lang/diagnostics";
import type { McpNode } from "../parser/ast";

const PACKAGE_RUNNERS = ["npx", "bunx", "uvx"];
const PACKAGE_FLAGS = ["-p", "--package", "--from"];
const EXACT_VERSION = /^(@[^/@]+\/)?[^@=<>~^]+@\d+\.\d+\.\d+([-+][\w.-]+)?$/;
const EXACT_PYTHON_VERSION = /^[^@=<>~!]+==\d+(\.\d+)*[\w.+-]*$/;

/** A package runner without a version runs whatever was published last. The message repeats no argument. */
export function analyzeMcp(server: McpNode): Diagnostic[] {
  const [runner = "", ...inline] = server.command?.trim().split(/\s+/) ?? [];
  if (!PACKAGE_RUNNERS.includes(runner)) return [];
  const name = packageOf([...inline, ...server.args]);
  if (name === undefined || isPinned(runner, name)) return [];
  return [
    {
      code: "lint/unpinned-package",
      severity: "warning",
      message: `mcp '${server.name}' runs a package with '${runner}' without an exact version.`,
      span: server.nameSpan,
      help: `Pin it, for example ${runner === "uvx" ? "pkg==1.2.3" : "pkg@1.2.3"}.`,
    },
  ];
}

/** The package named by a flag, otherwise the first argument that is not one. */
function packageOf(args: string[]): string | undefined {
  for (const [index, arg] of args.entries()) {
    const [flag = "", value] = arg.split(/=(.*)/s);
    if (PACKAGE_FLAGS.includes(flag)) return value ?? args[index + 1];
    if (!arg.startsWith("-")) return arg;
  }
  return undefined;
}

function isPinned(runner: string, name: string): boolean {
  return EXACT_VERSION.test(name) || (runner === "uvx" && EXACT_PYTHON_VERSION.test(name));
}
