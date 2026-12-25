/** TypeScript for one IR statement. */
import type { Expr, Route, Stmt } from "../../../ir";
import { emitExpression } from "./emitExpression";
import { emitBounded, emitCollect, emitForEach, emitParallel } from "./emitLoops";
import { mark, pad } from "./lines";

export function emitBody(statements: Stmt[], level: number): string[] {
  return statements.map((statement) => emitStatement(statement, level));
}

function emitStatement(statement: Stmt, level: number): string {
  const indent = pad(level);

  switch (statement.op) {
    case "let":
      return `${indent}const ${statement.name} = ${emitExpression(statement.value)};`;
    case "eval":
      return `${indent}${emitExpression(statement.value)};`;
    case "return":
      return `${indent}${emitReturn(statement.value, statement.route)}`;
    case "stop": {
      const value = statement.value ? emitExpression(statement.value) : "undefined";
      return `${indent}return { __samStop: true as const, reason: ${emitExpression(statement.reason)}, value: ${value}, rounds: ${statement.rounds} };`;
    }
    case "yieldItem":
      return `${indent}return { kind: "yield", value: ${emitExpression(statement.value)} };`;
    case "append":
      return `${indent}${statement.list}.push(${emitExpression(statement.value)});`;
    case "if":
      return emitIf(statement, level);
    case "break":
      return `${indent}break;`;
    case "continue":
      return `${indent}continue;`;
    case "nextItem":
      return `${indent}return { kind: "continue" };`;
    case "forEach":
      return emitForEach(statement, level);
    case "parallel":
      return emitParallel(statement, level);
    case "collect":
      return emitCollect(statement, level);
    case "bounded":
      return emitBounded(statement, level);
  }
}

/** Loops hand a `return` to the code around them in an envelope. */
function emitReturn(value: Expr | undefined, route: Route): string {
  const code = value ? emitExpression(value) : "";
  if (route === "worker") return `return { kind: "return", value: ${code || "undefined"} };`;
  if (route === "loop") return `return { __samReturn: true, value: ${code || "undefined"} };`;
  return code ? `return ${code};` : "return;";
}

function emitIf({ condition, then, else: otherwise, node }: Extract<Stmt, { op: "if" }>, level: number): string {
  const indent = pad(level);
  const thenLines = [...mark(node, "then", `${indent}  `), ...emitBody(then, level + 1)];
  const elseLines = [...mark(node, "else", `${indent}  `), ...emitBody(otherwise, level + 1)];
  const code = `${indent}if (${emitExpression(condition)}) {\n${thenLines.join("\n")}\n${indent}}`;
  return elseLines.length === 0 ? code : `${code} else {\n${elseLines.join("\n")}\n${indent}}`;
}
