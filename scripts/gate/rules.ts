// Fixed rules over the diff. They need no model and no run.
import type { Adapter } from "./adapters/adapter";
import type { ChangedFile } from "./types";

const SECRET = /AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{30,}|gsk_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

export function fixedRules(
  files: ChangedFile[],
  adapter: Adapter,
  read: (side: "base" | "head", path: string) => string,
): string[] {
  return files.flatMap((file) => {
    const alerts: string[] = [];
    const before = file.status === "added" ? "" : read("base", file.path);
    const after = file.status === "deleted" ? "" : read("head", file.path);
    if (file.added.some((line) => SECRET.test(line))) alerts.push(`Something that looks like a secret in ${file.path}`);
    if (file.path.startsWith(".github/")) alerts.push(`A workflow changed: ${file.path}`);
    alerts.push(...adapter.manifestAlerts(file.path, before, after));
    if (adapter.isTest(file.path)) alerts.push(...weakened(file, adapter, before, after));
    else if (adapter.handles(file.path)) {
      const now = new Set(adapter.exports(after));
      const gone = adapter.exports(before).filter((name) => !now.has(name));
      if (gone.length) alerts.push(`No longer exported from ${file.path}: ${gone.join(", ")}`);
    }
    return alerts;
  });
}

function weakened(file: ChangedFile, adapter: Adapter, before: string, after: string): string[] {
  if (file.status === "deleted") return [`A test file was removed: ${file.path}`];
  const was = adapter.testMarkers(before);
  const is = adapter.testMarkers(after);
  return [
    is.tests < was.tests && `Fewer tests in ${file.path}: ${was.tests} → ${is.tests}`,
    is.assertions < was.assertions && `Fewer assertions in ${file.path}: ${was.assertions} → ${is.assertions}`,
    is.skips > was.skips && `A test is now skipped in ${file.path}`,
  ].filter((alert) => alert !== false);
}
