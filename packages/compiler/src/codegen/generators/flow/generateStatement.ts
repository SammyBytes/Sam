import type {
  ForStatementNode,
  LoopExpressionNode,
  StatementNode,
} from "../../../parser/ast";
import { markLines, nodeIdFor, type GenerateContext } from "./context";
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
      if (statement.value.type === "LoopExpression") {
        return generateLoopExpressionLet(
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
      if (statement.expression.type === "LoopExpression") {
        return generateLoopExpressionLet(
          undefined,
          statement.expression,
          indentLevel,
          context,
        );
      }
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
      if (
        context.returnMode === "forExpression" ||
        context.returnMode === "loopExpression"
      ) {
        const retVal = returnValue || "undefined";
        return `${indent}return { __samReturn: true, value: ${retVal} };`;
      }
      const isEarlyReturn = returnValue ? `return ${returnValue};` : "return;";
      return `${indent}${isEarlyReturn}`;
    }
    case "StopStatement": {
      if (
        !context.boundedLoopRoundsName ||
        context.returnMode !== "loopExpression"
      ) {
        throw new Error("'stop' outside of a bounded loop is not supported.");
      }
      const reason = generateExpression(statement.reason, context);
      const value = statement.value
        ? generateExpression(statement.value, context)
        : "undefined";
      return `${indent}return { __samStop: true as const, reason: ${reason}, value: ${value}, rounds: ${context.boundedLoopRoundsName} };`;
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
      const thenBlock = [
        ...markLines(context, statement, "then", `${indent}  `),
        ...statement.thenBranch.map((stmt) =>
          generateStatement(stmt, indentLevel + 1, context),
        ),
      ].join("\n");

      const elseLines = [
        ...markLines(context, statement, "else", `${indent}  `),
        ...(statement.elseBranch ?? []).map((stmt) =>
          generateStatement(stmt, indentLevel + 1, context),
        ),
      ];
      const elseBlock = elseLines.length > 0 ? elseLines.join("\n") : null;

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
    const nodeId = nodeIdFor(context, forNode);
    const signalProp =
      (context.signalName ? `, signal: ${context.signalName}` : "") +
      (nodeId ? `, node: ${JSON.stringify(nodeId)}` : "");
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
  const watched = nodeIdFor(context, forNode) !== undefined;

  return [
    `${indent}const ${loopVar} = await (async () => {`,
    `${indent}  const ${accumulatorName}: any[] = [];`,
    ...markLines(context, forNode, "enter", `${indent}  `),
    ...(watched ? [`${indent}  try {`] : []),
    `${indent}  for (const ${forNode.iterator} of ${iterable}) {`,
    ...markLines(context, forNode, "iteration", `${indent}    `),
    body,
    `${indent}  }`,
    ...(watched
      ? [
          `${indent}  } finally {`,
          ...markLines(context, forNode, "exit", `${indent}    `),
          `${indent}  }`,
        ]
      : []),
    `${indent}  return { __samReturn: false as const, value: ${accumulatorName} };`,
    `${indent}})();`,
    `${indent}if (${loopVar}.__samReturn) ${earlyReturn}`,
    `${indent}const ${varName} = ${loopVar}.value;`,
  ].join("\n");
}

function generateLoopExpressionLet(
  varName: string | undefined,
  loopNode: LoopExpressionNode,
  indentLevel: number,
  context: GenerateContext,
): string {
  const indent = "  ".repeat(indentLevel);
  const maxRounds = generateExpression(loopNode.maxRounds, context);
  const label = varName ?? "result";
  const innerVar = context.temps.take(`_loop_${label}`);
  const roundsName = context.temps.take(`_rounds_${label}`);
  const indexName = context.temps.take(`_i_${label}`);
  const maxName = context.temps.take(`_max_${label}`);

  const bodyContext: GenerateContext = {
    ...context,
    returnMode: "loopExpression",
    loopKind: "sequential",
    accumulatorName: undefined,
    boundedLoopRoundsName: roundsName,
  };
  const body = loopNode.body
    .map((stmt) => generateStatement(stmt, indentLevel + 2, bodyContext))
    .join("\n");
  const earlyReturn = generateEarlyReturn(innerVar, context);

  const watched = nodeIdFor(context, loopNode) !== undefined;
  const lines = [
    `${indent}const ${innerVar}: any = await (async () => {`,
    `${indent}  const ${maxName} = (${maxRounds});`,
    `${indent}  if (!Number.isInteger(${maxName}) || ${maxName} < 1) {`,
    `${indent}    throw new Error("'max_rounds' must be a positive integer.");`,
    `${indent}  }`,
    `${indent}  let ${roundsName} = 0;`,
    ...markLines(context, loopNode, "enter", `${indent}  `),
    ...(watched ? [`${indent}  try {`] : []),
    `${indent}  for (let ${indexName} = 0; ${indexName} < ${maxName}; ${indexName}++) {`,
    `${indent}    ${roundsName} = ${indexName} + 1;`,
    ...markLines(context, loopNode, "iteration", `${indent}    `),
    body,
    `${indent}  }`,
    ...(watched
      ? [
          `${indent}  } finally {`,
          ...markLines(context, loopNode, "exit", `${indent}    `),
          `${indent}  }`,
        ]
      : []),
    `${indent}  return { __samStop: false as const, reason: "max_rounds", value: undefined, rounds: ${roundsName} };`,
    `${indent}})();`,
    `${indent}if (${innerVar}.__samReturn) ${earlyReturn}`,
  ];

  if (varName) {
    lines.push(
      `${indent}const ${varName} = { value: ${innerVar}.value, rounds: ${innerVar}.rounds, stop_reason: ${innerVar}.reason };`,
    );
  }

  return lines.join("\n");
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

    const loop = `${indent}for (const ${iterator} of ${iterable}) {\n${[
      ...markLines(context, statement, "iteration", `${indent}  `),
      body,
    ].join("\n")}\n${indent}}`;
    if (nodeIdFor(context, statement) === undefined) return loop;

    // The loop lives inside try/finally so `exit` also fires on break/return.
    const inner = loop
      .split("\n")
      .map((line) => `  ${line}`)
      .join("\n");
    return [
      ...markLines(context, statement, "enter", indent),
      `${indent}try {`,
      inner,
      `${indent}} finally {`,
      ...markLines(context, statement, "exit", `${indent}  `),
      `${indent}}`,
    ].join("\n");
  }

  const resultVar = context.temps.take("_res");
  const parallel = generateExpression(statement.parallel, context);
  const ordered = (statement.ordered ?? true) ? "true" : "false";
  const nodeId = nodeIdFor(context, statement);
  const signalProp =
    (context.signalName ? `, signal: ${context.signalName}` : "") +
    (nodeId ? `, node: ${JSON.stringify(nodeId)}` : "");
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
