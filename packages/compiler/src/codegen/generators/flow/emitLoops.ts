/** TypeScript for the four loop forms. */
import type { BoundedLoop, CollectLoop, ParallelLoop, Route, Stmt } from "../../../ir";
import { emitExpression } from "./emitExpression";
import { emitBody } from "./emitStatement";
import { mark, pad } from "./lines";

export function emitForEach({ item, iterable, body, node }: Extract<Stmt, { op: "forEach" }>, level: number): string {
  const indent = pad(level);
  const inner = [...mark(node, "iteration", `${indent}  `), emitBody(body, level + 1).join("\n")];
  const loop = `${indent}for (const ${item} of ${emitExpression(iterable)}) {\n${inner.join("\n")}\n${indent}}`;
  if (!node) return loop;

  // inside try/finally so `exit` also fires on break and return
  return [
    ...mark(node, "enter", indent),
    `${indent}try {`,
    loop.split("\n").map((line) => `  ${line}`).join("\n"),
    `${indent}} finally {`,
    ...mark(node, "exit", `${indent}  `),
    `${indent}}`,
  ].join("\n");
}

export function emitParallel(loop: ParallelLoop, level: number): string {
  const indent = pad(level);
  const signal = (loop.cancel ? `, signal: ${loop.cancel}` : "") + (loop.node ? `, node: ${JSON.stringify(loop.node)}` : "");
  const settings = `{ parallel: ${emitExpression(loop.limit)}, ordered: ${loop.ordered}${signal} }`;
  const leave = emitCarriedReturn(loop.result, loop.exit);
  const after =
    loop.bind === undefined
      ? [`${indent}if (${loop.result}.kind === "return") {`, `${indent}  ${leave}`, `${indent}}`]
      : [`${indent}if (${loop.result}.kind === "return") ${leave}`, `${indent}const ${loop.bind} = ${loop.result}.values;`];

  return [
    `${indent}const ${loop.result} = await sam.mapParallel(${emitExpression(loop.iterable)}, ${settings}, async (${loop.item}, ${loop.itemCancel}) => {`,
    emitBody(loop.body, level + 1).join("\n"),
    `${indent}  return { kind: "continue" };`,
    `${indent}});`,
    ...after,
  ].join("\n");
}

export function emitCollect(loop: CollectLoop, level: number): string {
  const indent = pad(level);
  const body = emitBody(loop.body, level + 2).join("\n");

  return [
    `${indent}const ${loop.outcome} = await (async () => {`,
    `${indent}  const ${loop.list}: any[] = [];`,
    ...traced(loop.node, indent, [
      `${indent}  for (const ${loop.item} of ${emitExpression(loop.iterable)}) {`,
      ...mark(loop.node, "iteration", `${indent}    `),
      body,
      `${indent}  }`,
    ]),
    `${indent}  return { __samReturn: false as const, value: ${loop.list} };`,
    `${indent}})();`,
    `${indent}if (${loop.outcome}.__samReturn) ${emitCarriedReturn(loop.outcome, loop.exit)}`,
    `${indent}const ${loop.bind} = ${loop.outcome}.value;`,
  ].join("\n");
}

export function emitBounded(loop: BoundedLoop, level: number): string {
  const indent = pad(level);
  const { outcome, rounds, index, max, bind } = loop;
  const body = emitBody(loop.body, level + 2).join("\n");

  return [
    `${indent}const ${outcome}: any = await (async () => {`,
    `${indent}  const ${max} = (${emitExpression(loop.maxRounds)});`,
    `${indent}  if (!Number.isInteger(${max}) || ${max} < 1) {`,
    `${indent}    throw new Error("'max_rounds' must be a positive integer.");`,
    `${indent}  }`,
    `${indent}  let ${rounds} = 0;`,
    ...traced(loop.node, indent, [
      `${indent}  for (let ${index} = 0; ${index} < ${max}; ${index}++) {`,
      `${indent}    ${rounds} = ${index} + 1;`,
      ...mark(loop.node, "iteration", `${indent}    `),
      body,
      `${indent}  }`,
    ]),
    `${indent}  return { __samStop: false as const, reason: "max_rounds", value: undefined, rounds: ${rounds} };`,
    `${indent}})();`,
    `${indent}if (${outcome}.__samReturn) ${emitCarriedReturn(outcome, loop.exit)}`,
    ...(bind === undefined ? [] : [`${indent}const ${bind} = { value: ${outcome}.value, rounds: ${outcome}.rounds, stop_reason: ${outcome}.reason };`]),
  ].join("\n");
}

/** Wraps a loop so its `enter` and `exit` are reported however it ends. */
function traced(node: string | undefined, indent: string, loop: string[]): string[] {
  if (!node) return loop;
  return [...mark(node, "enter", `${indent}  `), `${indent}  try {`, ...loop, `${indent}  } finally {`, ...mark(node, "exit", `${indent}    `), `${indent}  }`];
}

/** Passes on a `return` that came out of an inner scope. */
function emitCarriedReturn(holder: string, route: Route): string {
  if (route === "worker") return `return { kind: "return", value: ${holder}.value };`;
  if (route === "loop") return `return { __samReturn: true as const, value: ${holder}.value };`;
  return `return ${holder}.value;`;
}
