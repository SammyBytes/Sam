import type { CodegenOptions } from "./options";

/**
 * How the program gets `z` and the runtime: `import`, or globals when a host
 * runs it in place.
 */
export function generateImports(usesZod: boolean, runtimeSymbols: readonly string[], options?: CodegenOptions): string[] {
  if (options?.useGlobalRuntime) return fromGlobals(usesZod, runtimeSymbols);

  const zod = JSON.stringify(options?.zodImportPath ?? "zod");
  const runtime = JSON.stringify(options?.runtimeImportPath ?? "@sam-lang/runtime");
  return [
    ...(usesZod ? [`import { z } from ${zod};`] : []),
    ...(runtimeSymbols.length > 0 ? [`import { ${runtimeSymbols.join(", ")} } from ${runtime};`] : []),
  ];
}

function fromGlobals(usesZod: boolean, runtimeSymbols: readonly string[]): string[] {
  const lines = usesZod ? [`const { z } = globalThis as unknown as { z: typeof import("zod").z };`] : [];
  if (runtimeSymbols.length === 0) return lines;

  const typed = runtimeSymbols.map((name) => `${name}: typeof import("@sam-lang/runtime").${name}`).join(", ");
  return [...lines, `const { ${runtimeSymbols.join(", ")} } = globalThis as unknown as { ${typed} };`];
}
