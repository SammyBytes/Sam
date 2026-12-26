// Reading TypeScript sources without a parser: which lines can carry behavior.

const PUNCTUATION = /^[\s{}()[\];,]*$/;
const IMPORT = /^(import\b|export\s+(type\s+)?(\{[^}]*\}|\*)\s+from\b)/;
const TYPE_START = /^(export\s+)?(declare\s+)?(interface\s+\w|type\s+\w+[^=]*=)/;

export function codeLines(source: string): Set<number> {
  const code = new Set<number>();
  let comment = false;
  let type: { depth: number } | undefined;
  source.split("\n").forEach((raw, index) => {
    let line = raw.trim();
    if (comment) {
      const end = line.indexOf("*/");
      if (end < 0) return;
      comment = false;
      line = line.slice(end + 2).trim();
    }
    line = line.replace(/\/\*.*?\*\//g, "").trim();
    if (line.startsWith("/*")) comment = true;
    if (!line || line.startsWith("//") || line.startsWith("/*")) return;
    if (!type && TYPE_START.test(line)) type = { depth: 0 };
    if (type) {
      type.depth += (line.match(/[{(]/g)?.length ?? 0) - (line.match(/[})]/g)?.length ?? 0);
      // a union goes on until its semicolon
      if (type.depth <= 0 && /[;}]$/.test(line)) type = undefined;
      return;
    }
    if (!PUNCTUATION.test(line) && !IMPORT.test(line)) code.add(index + 1);
  });
  return code;
}

export function testMarkers(source: string) {
  const count = (pattern: RegExp) => source.match(pattern)?.length ?? 0;
  return {
    tests: count(/^\s*(test|it)(\.\w+)*\s*\(/gm),
    assertions: count(/\bexpect\s*\(/g),
    skips: count(/^\s*(test|it|describe)\.(skip|todo|only|if|skipIf)\b/gm),
  };
}

export function exportedNames(source: string): string[] {
  return [...source.matchAll(/^export\s+(?:async\s+)?(?:default\s+)?(?:abstract\s+)?(?:const|let|function\*?|class|interface|type|enum)\s+(\w+)/gm)].map((m) => m[1]!);
}

export function manifestAlerts(file: string, before: string, after: string): string[] {
  if (!file.endsWith("package.json")) return [];
  const read = (text: string) => {
    try {
      return JSON.parse(text || "{}") as Record<string, Record<string, string> | undefined>;
    } catch {
      return {};
    }
  };
  const [was, is] = [read(before), read(after)];
  const added = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]
    .flatMap((group) => Object.keys(is[group] ?? {}).filter((name) => !(name in (was[group] ?? {}))));
  return [
    ...added.map((name) => `New dependency in ${file}: ${name}`),
    ...(JSON.stringify(was.scripts) === JSON.stringify(is.scripts) ? [] : [`Scripts changed in ${file}`]),
  ];
}
