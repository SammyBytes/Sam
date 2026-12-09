import type {
  ForStatementNode,
  StatementNode,
} from "../../../parser/ast";
import type { GenerateContext } from "./context";
import { generateExpression } from "./generateExpression";
import { generateEarlyReturn } from "./generateReturn";

/** Emits the TypeScript statements for one `.sb` statement. */
export function generateStatement(
  statement: StatementNode,
  indentLevel: number,
  context: GenerateContext,
): string {
  const indent = "  ".repeat(indentLevel);

  switch (statement.type) {
    case "LetStatement": {
      const varName = statement.name;
      if (statement.value.type === "ForStatement") {
        return generateForExpressionLet(
          String(varName),
          statement.value,
          indentLevel,
          context,
        );
      }

      const varValue = generateExpression(statement.value, context);
      return `${indent}const ${varName} = ${varValue};`;
    }
    case "ExpressionStatement": {
      const exprValue = generateExpression(statement.expression, context);
      return `${indent}${exprValue};`;
    }
    case "ReturnStatement": {
      const returnValue = statement.value
        ? generateExpression(statement.value, context)
        : "";
      if (context.returnMode === "worker") {
        const retVal = returnValue || "undefined";
        return `${indent}return { kind: "return", value: ${retVal} };`;
      }
      if (context.returnMode === "forExpression") {
        const retVal = returnValue || "undefined";
        return `${indent}return { __samReturn: true, value: ${retVal} };`;
      }
      const isEarlyReturn = returnValue ? `return ${returnValue};` : "return;";
      return `${indent}${isEarlyReturn}`;
    }
    case "YieldStatement": {
      const yieldValue = generateExpression(statement.value, context);
      if (context.loopKind === "parallel") {
        return `${indent}return { kind: "yield", value: ${yieldValue} };`;
      }
      if (context.accumulatorName) {
        return `${indent}${context.accumulatorName}.push(${yieldValue});`;
      }
      throw new Error("'yield' outside of a for-expression is not supported.");
    }
    case "IfStatement": {
      const condition = generateExpression(statement.condition, context);
      const thenBlock = statement.thenBranch
        .map((stmt) => generateStatement(stmt, indentLevel + 1, context))
        .join("\n");

      const elseBlock = statement.elseBranch
        ? statement.elseBranch
            .map((stmt) => generateStatement(stmt, indentLevel + 1, context))
            .join("\n")
        : null;

      let ifStatementCode = `${indent}if (${condition}) {\n${thenBlock}\n${indent}}`;
      if (elseBlock) {
        ifStatementCode += ` else {\n${elseBlock}\n${indent}}`;
      }
      return ifStatementCode;
    }
    case "ForStatement": {
      return generateForStatement(statement, indentLevel, context);
    }
    case "BreakStatement":
      return generateBreakStatement(statement, indentLevel);
    case "ContinueStatement":
      return generateContinueStatement(statement, indentLevel, context);
    default:
      throw new Error(`Unsupported statement type: ${statement}`);
  }
}

function generateForExpressionLet(
  varName: string,
  forNode: ForStatementNode,
  indentLevel: number,
  context: GenerateContext,
): string {
  const indent = "  ".repeat(indentLevel);
  const iterable = generateExpression(forNode.iterable, context);

  if (forNode.parallel !== undefined) {
    const resultVar = context.temps.take(`_res_${varName}`);
    const parallel = generateExpression(forNode.parallel, context);
    const ordered = (forNode.ordered ?? true) ? "true" : "false";
    const signalProp = context.signalName
      ? `, signal: ${context.signalName}`
      : "";
    const workerSignal = context.temps.take("signal");
    const workerContext: GenerateContext = {
      ...context,
      signalName: workerSignal,
      returnMode: "worker",
      loopKind: "parallel",
      accumulatorName: undefined,
    };
    const workerBody = forNode.body
      .map((stmt) => generateStatement(stmt, indentLevel + 1, workerContext))
      .join("\n");
    const earlyReturn = generateEarlyReturn(resultVar, context);

    return [
      `${indent}const ${resultVar} = await sam.mapParallel(${iterable}, { parallel: ${parallel}, ordered: ${ordered}${signalProp} }, async (${forNode.iterator}, ${workerSignal}) => {`,
      workerBody,
      `${indent}  return { kind: "continue" };`,
      `${indent}});`,
      `${indent}if (${resultVar}.kind === "return") ${earlyReturn}`,
      `${indent}const ${varName} = ${resultVar}.values;`,
    ].join("\n");
  }

  const loopVar = context.temps.take(`_loop_${varName}`);
  const accumulatorName = context.temps.take("_acc");
  const bodyContext: GenerateContext = {
    ...context,
    returnMode: "forExpression",
    loopKind: "sequential",
    accumulatorName,
  };
  const body = forNode.body
    .map((stmt) => generateStatement(stmt, indentLevel + 2, bodyContext))
    .join("\n");
  const earlyReturn = generateEarlyReturn(loopVar, context);

  return [
    `${indent}const ${loopVar} = await (async () => {`,
    `${indent}  const ${accumulatorName}: any[] = [];`,
    `${indent}  for (const ${forNode.iterator} of ${iterable}) {`,
    body,
    `${indent}  }`,
    `${indent}  return { __samReturn: false as const, value: ${accumulatorName} };`,
    `${indent}})();`,
    `${indent}if (${loopVar}.__samReturn) ${earlyReturn}`,
    `${indent}const ${varName} = ${loopVar}.value;`,
  ].join("\n");
}

function generateForStatement(
  statement: StatementNode,
  indentLevel: number,
  context: GenerateContext,
): string {
  if (statement.type !== "ForStatement") {
    throw new Error("Expected a ForStatement node");
  }

  const indent = "  ".repeat(indentLevel);
  const iterator = statement.iterator;
  const iterable = generateExpression(statement.iterable, context);

  if (statement.parallel === undefined) {
    const bodyContext: GenerateContext = {
      ...context,
      loopKind: "sequential",
    };
    const body = statement.body
      .map((stmt) => generateStatement(stmt, indentLevel + 1, bodyContext))
      .join("\n");

    return `${indent}for (const ${iterator} of ${iterable}) {\n${body}\n${indent}}`;
  }

  const resultVar = context.temps.take("_res");
  const parallel = generateExpression(statement.parallel, context);
  const ordered = (statement.ordered ?? true) ? "true" : "false";
  const signalProp = context.signalName
    ? `, signal: ${context.signalName}`
    : "";
  const workerSignal = context.temps.take("signal");
  const workerContext: GenerateContext = {
    ...context,
    signalName: workerSignal,
    returnMode: "worker",
    loopKind: "parallel",
    accumulatorName: undefined,
  };
  const workerBody = statement.body
    .map((stmt) => generateStatement(stmt, indentLevel + 1, workerContext))
    .join("\n");

  const earlyReturn = generateEarlyReturn(resultVar, context);

  return [
    `${indent}const ${resultVar} = await sam.mapParallel(${iterable}, { parallel: ${parallel}, ordered: ${ordered}${signalProp} }, async (${iterator}, ${workerSignal}) => {`,
    workerBody,
    `${indent}  return { kind: "continue" };`,
    `${indent}});`,
    `${indent}if (${resultVar}.kind === "return") {`,
    `${indent}  ${earlyReturn}`,
    `${indent}}`,
  ].join("\n");
}

function generateBreakStatement(
  statement: StatementNode,
  indentLevel: number,
): string {
  if (statement.type !== "BreakStatement") {
    throw new Error("Expected a BreakStatement node");
  }

  const indent = "  ".repeat(indentLevel);
  return `${indent}break;`;
}

function generateContinueStatement(
  statement: StatementNode,
  indentLevel: number,
  context: GenerateContext,
): string {
  if (statement.type !== "ContinueStatement") {
    throw new Error("Expected a ContinueStatement node");
  }

  const indent = "  ".repeat(indentLevel);
  if (context.loopKind === "parallel") {
    return `${indent}return { kind: "continue" };`;
  }
  return `${indent}continue;`;
}
