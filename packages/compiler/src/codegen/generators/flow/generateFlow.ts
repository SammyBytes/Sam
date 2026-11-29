import type {
  ExpressionNode,
  FlowNode,
  ForStatementNode,
  StatementNode,
  TypeAnnotation,
} from "../../../parser/ast";

const MAPPING_BINARY_OPERATOR: Record<string, string> = {
  "==": "===",
  "!=": "!==",
  "<": "<",
  ">": ">",
};

type LoopKind = "sequential" | "parallel";

/**
 * How a `return` statement must leave the generated code:
 * - `flow`: return from the flow function.
 * - `worker`: return a `WorkerOutcome` consumed by `sam.mapParallel`.
 * - `forExpression`: return the `__samReturn` envelope consumed by the
 *   enclosing for-expression IIFE, which in turn applies its own mode.
 */
type ReturnMode = "flow" | "worker" | "forExpression";

interface NameAllocator {
  take(preferred: string): string;
}

interface GenerateContext {
  flowNames: Set<string>;
  temps: NameAllocator;
  /** Name of the `AbortSignal` of the current parallel worker, if any. */
  signalName?: string;
  returnMode: ReturnMode;
  /** Nearest enclosing loop, used to route `continue` and `yield`. */
  loopKind?: LoopKind;
  /** Accumulator of the nearest enclosing for-expression, used by `yield`. */
  accumulatorName?: string;
}

function emitTsType(type: TypeAnnotation): string {
  if (type.kind === "ArrayType") {
    return `${emitTsType(type.elementType)}[]`;
  }

  return type.name;
}

function escapeTemplateChunk(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}

/**
 * Allocates deterministic, collision-free identifiers for generated helpers.
 * The preferred name is kept for the first allocation so existing output stays
 * stable; later allocations get a numeric suffix. User-declared identifiers are
 * reserved up front so generated temporaries can never shadow them.
 */
function createNameAllocator(reserved: Iterable<string>): NameAllocator {
  const used = new Set(reserved);

  return {
    take(preferred: string): string {
      if (!used.has(preferred)) {
        used.add(preferred);
        return preferred;
      }

      let suffix = 2;
      while (used.has(`${preferred}_${suffix}`)) {
        suffix++;
      }

      const name = `${preferred}_${suffix}`;
      used.add(name);
      return name;
    },
  };
}

function collectDeclaredNames(flowNode: FlowNode): Set<string> {
  const names = new Set<string>(["sam", "z", "chunk"]);

  const walkStatements = (statements: StatementNode[]): void => {
    for (const statement of statements) {
      switch (statement.type) {
        case "LetStatement": {
          const declared = Array.isArray(statement.name)
            ? statement.name
            : [statement.name];
          for (const name of declared) {
            names.add(name);
          }
          if (statement.value.type === "ForStatement") {
            names.add(statement.value.iterator);
            walkStatements(statement.value.body);
          }
          break;
        }
        case "ForStatement":
          names.add(statement.iterator);
          walkStatements(statement.body);
          break;
        case "IfStatement":
          walkStatements(statement.thenBranch);
          if (statement.elseBranch) {
            walkStatements(statement.elseBranch);
          }
          break;
      }
    }
  };

  for (const param of flowNode.params) {
    names.add(param.name);
  }
  walkStatements(flowNode.body);

  return names;
}

function generateEarlyReturn(
  resultVar: string,
  context: GenerateContext,
): string {
  if (context.returnMode === "worker") {
    return `return { kind: "return", value: ${resultVar}.value };`;
  }
  if (context.returnMode === "forExpression") {
    return `return { __samReturn: true as const, value: ${resultVar}.value };`;
  }
  return `return ${resultVar}.value;`;
}

export function generateFlow(
  flowNode: FlowNode,
  flowNames: Set<string> = new Set(),
): string {
  const functionName = flowNode.name;
  const functionIsPrivate = flowNode.isPrivate;

  const functionParams = flowNode.params
    .map((param) => {
      const paramType = param.type ? `: ${emitTsType(param.type)}` : "";
      return `${param.name}${paramType}`;
    })
    .join(", ");

  const context: GenerateContext = {
    flowNames,
    temps: createNameAllocator(collectDeclaredNames(flowNode)),
    returnMode: "flow",
  };

  const functionBody =
    flowNode.body.length === 0
      ? ""
      : flowNode.body
          .map((statement) => generateStatement(statement, 1, context))
          .join("\n");

  return `${!functionIsPrivate ? "export " : ""}async function ${functionName}(${functionParams}) {\n${functionBody}\n}`;
}

function generateStatement(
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

function generateExpression(
  expression: ExpressionNode,
  context: GenerateContext,
): string {
  switch (expression.type) {
    case "Literal":
      return JSON.stringify(expression.value);
    case "Identifier":
      return expression.name;
    case "TemplateLiteral": {
      let result = "`";
      expression.quasis.forEach((quasi, index) => {
        result += escapeTemplateChunk(quasi.value);
        const interpolated = expression.expressions[index];
        if (interpolated !== undefined) {
          const exprCode = generateExpression(interpolated, context);
          result += `\${typeof (${exprCode}) === "object" && (${exprCode}) !== null ? JSON.stringify(${exprCode}) : (${exprCode})}`;
        }
      });
      return `${result}\``;
    }
    case "MemberExpression": {
      const object = generateExpression(expression.object, context);
      return `${object}.${expression.property}`;
    }
    case "BinaryExpression": {
      const left = generateExpression(expression.left, context);
      const right = generateExpression(expression.right, context);
      const operator =
        MAPPING_BINARY_OPERATOR[expression.operator] || expression.operator;
      return `${left} ${operator} ${right}`;
    }
    case "UnaryExpression": {
      const argument = generateExpression(expression.argument, context);
      return `${expression.operator}${argument}`;
    }
    case "UseExpression": {
      const inputPrompt = generateExpression(expression.inputPrompt, context);
      const name = JSON.stringify(expression.agentName);
      const isSafe = expression.variant === "safe";
      const optionsArg = context.signalName
        ? `, { signal: ${context.signalName} }`
        : "";
      if (!isSafe) {
        return `await sam.useUnsafe(${name}, ${inputPrompt}${optionsArg})`;
      }
      const schema = `${expression.schema}Schema`;
      return `await sam.use(${name}, ${inputPrompt}, ${schema}${optionsArg})`;
    }
    case "CallExpression": {
      const callee = generateExpression(expression.callee, context);

      return generateFlowFunctionCall(
        callee,
        expression.arguments,
        context,
      );
    }

    case "ArrayExpression": {
      const elements = expression.elements
        .map((el) => generateExpression(el, context))
        .join(", ");
      return `[${elements}]`;
    }
    default:
      throw new Error(`Unsupported expression type: ${expression}`);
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

function generateFlowFunctionCall(
  flowName: string,
  args: ExpressionNode[],
  context: GenerateContext,
): string {
  const argsCode = args
    .map((arg) => generateExpression(arg, context))
    .join(", ");

  const isFlowCall = context.flowNames.has(flowName);
  return isFlowCall
    ? `(await ${flowName}(${argsCode}))`
    : `${flowName}(${argsCode})`;
}
