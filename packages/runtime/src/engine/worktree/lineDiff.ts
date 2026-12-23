/** Above this, two files are told apart as a whole: the table would be too large. */
const MOST_CELLS = 4_000_000;
const CONTEXT = 3;

/** The lines one text gained and lost, and both told in the unified way. */
export function lineDiff(before: Uint8Array, after: Uint8Array): { added: number; removed: number; text: string } {
  if (before.includes(0) || after.includes(0)) return { added: 0, removed: 0, text: "(not text)" };
  const lines = (content: Uint8Array) => {
    const all = new TextDecoder().decode(content).split("\n");
    if (all.at(-1) === "") all.pop();
    return all;
  };
  const a = lines(before);
  const b = lines(after);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const old = a.slice(head, a.length - tail);
  const next = b.slice(head, b.length - tail);

  // longest common run of lines between the two middles
  const marks: string[] = [];
  if (old.length * next.length > MOST_CELLS) marks.push(...old.map((line) => `-${line}`), ...next.map((line) => `+${line}`));
  else {
    const width = next.length + 1;
    const table = new Uint32Array((old.length + 1) * width);
    for (let i = old.length - 1; i >= 0; i--) {
      for (let j = next.length - 1; j >= 0; j--) {
        table[i * width + j] = old[i] === next[j] ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < old.length || j < next.length) {
      if (i < old.length && j < next.length && old[i] === next[j]) {
        marks.push(` ${old[i]}`);
        i++;
        j++;
      } else if (j >= next.length || (i < old.length && table[(i + 1) * width + j]! >= table[i * width + j + 1]!)) marks.push(`-${old[i++]}`);
      else marks.push(`+${next[j++]}`);
    }
  }
  const added = marks.filter((line) => line.startsWith("+")).length;
  const removed = marks.filter((line) => line.startsWith("-")).length;
  if (!added && !removed) return { added, removed, text: "" };

  const all = [...a.slice(0, head).map((line) => ` ${line}`), ...marks, ...a.slice(a.length - tail).map((line) => ` ${line}`)];
  const shown = all.map((_, at) => all.slice(Math.max(0, at - CONTEXT), at + CONTEXT + 1).some((line) => !line.startsWith(" ")));
  const text: string[] = [];
  let oldLine = 1;
  let newLine = 1;
  all.forEach((line, at) => {
    if (shown[at]) {
      if (!shown[at - 1]) text.push(`@@ -${oldLine} +${newLine} @@`);
      text.push(line);
    }
    if (!line.startsWith("+")) oldLine++;
    if (!line.startsWith("-")) newLine++;
  });
  return { added, removed, text: text.join("\n") };
}
