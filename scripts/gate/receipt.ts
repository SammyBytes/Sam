import { rangesOf } from "./diff";
import type { LineVerdict, Receipt } from "./types";
import { toRead } from "./verdict";

const count = <T>(items: T[], keep: (item: T) => boolean) => items.filter(keep).length;

function why(lines: LineVerdict[]): string {
  const reasons = new Set<string>();
  for (const l of lines) reasons.add(l.state === "unchecked" ? "not checked" : l.textOnly ? "only a message is untested" : "not caught");
  if (lines.some((l) => l.sensitive)) reasons.add("sensitive");
  return [...reasons].join(", ");
}

/** Consecutive lines of one file become one entry, in the order they came. */
function entries(lines: LineVerdict[]): string[] {
  const files = [...new Set(lines.map((l) => l.file))];
  return files.flatMap((file) => {
    const mine = lines.filter((l) => l.file === file);
    return rangesOf(mine.map((l) => l.line)).map(([from, to]) => {
      const inside = mine.filter((l) => l.line >= from && l.line <= to);
      return `- \`${file}:${from}${to > from ? `-${to}` : ""}\` — ${why(inside)}`;
    });
  });
}

export function renderReceipt(receipt: Receipt): string {
  const { promises, lines, notChecked, alerts } = receipt;
  const read = toRead(lines);
  const percent = lines.length ? Math.round((read.length / lines.length) * 100) : 0;
  const promise = (state: string) => count(promises, (p) => p.state === state);
  const skipped = notChecked.reduce((sum, f) => sum + f.lines, 0);
  return [
    `# ${receipt.title}`,
    "",
    `**Read: ${read.length} of ${lines.length} changed code lines (${percent} %)**`,
    "",
    `- Promises: ${promise("held")} held, ${promise("broken")} broken, ${promise("weak")} weak, ${promise("untested")} untested`,
    `- Lines: ${count(lines, (l) => l.state === "new-tests")} caught by new tests, ${count(lines, (l) => l.state === "old-tests")} only by the repository's tests, ${count(lines, (l) => l.state === "survived")} not caught, ${count(lines, (l) => l.state === "unchecked")} not checked`,
    `- Other changed lines, not checked: ${skipped} in ${notChecked.length} files`,
    `- Model cost: ${receipt.costUsd.toFixed(2)} USD`,
    "",
    "## Promises",
    "",
    ...promises.flatMap((p) => [`- **${p.state}** ${p.id}: ${p.text}`, ...p.failures.slice(0, 3).map((f) => `  - ${f}`)]),
    "",
    "## Alerts",
    "",
    ...(alerts.length ? alerts.map((a) => `- ${a}`) : ["None."]),
    "",
    "## Read these first",
    "",
    ...(read.length ? entries(read) : ["Nothing."]),
    "",
    "## Files not checked",
    "",
    ...(notChecked.length ? notChecked.map((f) => `- \`${f.file}\` (${f.lines} lines)`) : ["None."]),
    "",
    "Evidence, not a proof: a promise that is wrong or missing passes unnoticed.",
    "",
  ].join("\n");
}
