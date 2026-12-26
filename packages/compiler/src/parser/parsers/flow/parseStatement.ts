import { syntaxError } from "@sam-lang/diagnostics";
import type {
  ExpressionNode,
  FlowNode,
  ForStatementNode,
  StatementNode,
} from "../../ast";
import type { IParserContext } from "../../types";
import { spanFrom } from "../../span";
import { parseBlock } from "./parseBlock";
import { parseExpression } from "./parseExpression";
import { parseLoopExpression } from "./parseLoop";
import { parsePropagation, refusePropagation } from "./propagation";

export function parseStatement(context: IParserContext): StatementNode {
  const startToken = context.peek();
  return {
    ...parseStatementInner(context),
    span: spanFrom(startToken, context.previous()),
  };
}

function parseStatementInner(context: IParserContext): StatementNode {
  switch (context.peek().type) {
    case "LET":
      return parseLetStatement(context);

    case "IF":
      return parseIfStatement(context);

    case "RETURN":
      return parseReturnStatement(context);

    case "FOR":
      return parseForStatement(context);

    case "YIELD":
      return parseYieldStatement(context);

    case "BREAK":
      return parseBreakStatement(context);

    case "CONTINUE":
      return parseContinueStatement(context);

    case "LOOP":
      return {
        type: "ExpressionStatement",
        expression: parseLoopExpression(context),
      };

    case "STOP":
      return parseStopStatement(context);

    default:
      return parseExpressionStatement(context);
  }
}

function parseExpressionStatement(context: IParserContext): StatementNode {
  const expression = parseExpression(context);
  return { type: "ExpressionStatement", expression, ...parsePropagation(context, expression) };
}
function parseForStatement(context: IParserContext): StatementNode {
  const forToken = context.peek();
  context.consume("FOR", "Expected 'for' keyword");
  const iteratorToken = context.consume(
    "IDENTIFIER",
    "Expected identifier after 'for'",
  );
  context.consume("IN", "Expected 'in' after iterator");

  const iterableExpression = parseExpression(context);

  let parallel: ExpressionNode | undefined;
  let ordered: boolean | undefined;

  if (context.peek().type === "IDENTIFIER" && context.peek().value === "with") {
    context.advance(); // consume 'with'
    context.consume("LBRACE", "Expected '{' after 'with'");

    if (context.peek().type === "RBRACE") {
      syntaxError("Expected 'parallel' or 'ordered' inside 'with { ... }'");
    }

    const seenKeys = new Set<string>();

    while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
      const keyToken = context.peek();
      const isOptionName =
        keyToken.type === "IDENTIFIER" ||
        keyToken.type === "PARALLEL" ||
        keyToken.value === "parallel" ||
        keyToken.value === "ordered";

      if (!isOptionName) {
        syntaxError(
          `Expected option name ('parallel' or 'ordered') in 'with' block`,
        );
      }
      context.advance();

      if (seenKeys.has(keyToken.value)) {
        syntaxError(`Duplicate option '${keyToken.value}' in 'with' block`);
      }
      seenKeys.add(keyToken.value);

      context.consume("COLON", `Expected ':' after '${keyToken.value}'`);

      if (keyToken.value === "parallel") {
        parallel = parseExpression(context);
      } else if (keyToken.value === "ordered") {
        const boolToken = context.peek();
        if (boolToken.type !== "BOOLEAN") {
          syntaxError(
            "Expected boolean literal ('true' or 'false') for 'ordered'",
          );
        }
        context.advance();
        ordered = boolToken.value === "true";
      } else {
        syntaxError(`Unknown option '${keyToken.value}' in 'with' block`);
      }

      if (context.peek().type === "COMMA") {
        context.advance();
      } else {
        break;
      }
    }

    context.consume("RBRACE", "Expected '}' after 'with { ... }'");
  }

  const body = parseBlock(context);
  if (parallel !== undefined) refusePropagation(body, forToken);

  return {
    type: "ForStatement",
    iterator: iteratorToken.value,
    iterable: iterableExpression,
    ...(parallel !== undefined ? { parallel } : {}),
    ...(ordered !== undefined ? { ordered } : {}),
    body,
    iteratorSpan: spanFrom(iteratorToken),
    span: spanFrom(forToken, context.previous()),
  };
}

function parseYieldStatement(context: IParserContext): StatementNode {
  context.consume("YIELD", "Expected 'yield' keyword");

  let value: ExpressionNode | undefined;
  if (
    !context.isAtEnd() &&
    context.peek().type !== "RBRACE" &&
    context.peek().type !== "SEMICOLON"
  ) {
    value = parseExpression(context);
  }

  if (context.peek().type === "SEMICOLON") {
    context.advance();
  }

  if (!value) {
    syntaxError("Expected an expression after 'yield'");
  }

  return {
    type: "YieldStatement",
    value,
  };
}

function parseLetStatement(context: IParserContext): StatementNode {
  context.consume("LET", "Expected 'let' keyword");
  const identifierToken = context.consume(
    "IDENTIFIER",
    "Expected identifier after 'let'",
  );
  context.consume("EQUALS", "Expected '=' after identifier");

  const expression =
    context.peek().type === "FOR"
      ? (parseForStatement(context) as ForStatementNode)
      : context.peek().type === "LOOP"
        ? parseLoopExpression(context)
        : parseExpression(context);

  return {
    type: "LetStatement",
    name: identifierToken.value,
    value: expression,
    nameSpan: spanFrom(identifierToken),
    ...parsePropagation(context, expression),
  };
}

function parseIfStatement(context: IParserContext): StatementNode {
  context.consume("IF", "Expected 'if' keyword");
  context.consume("LPAREN", "Expected '(' after 'if'");

  const condition = parseExpression(context);

  context.consume("RPAREN", "Expected ')' after condition");

  const thenBranch = parseBlock(context);

  let elseBranch: FlowNode["body"] | undefined = undefined;

  if (context.peek().type === "ELSE") {
    context.advance(); // Consume 'else'
    elseBranch = parseBlock(context);
  }

  return {
    type: "IfStatement",
    condition,
    thenBranch,
    elseBranch,
  };
}

function parseReturnStatement(context: IParserContext): StatementNode {
  context.consume("RETURN", "Expected 'return' keyword");

  let value: ExpressionNode | undefined = undefined;
  if (
    !context.isAtEnd() &&
    context.peek().type !== "RBRACE" &&
    context.peek().type !== "SEMICOLON"
  ) {
    value = parseExpression(context);
  }

  if (context.peek().type === "SEMICOLON") {
    context.advance();
  }

  return {
    type: "ReturnStatement",
    value,
  };
}

function parseBreakStatement(context: IParserContext): StatementNode {
  context.consume("BREAK", "Expected 'break' keyword");
  if (context.peek().type === "SEMICOLON") {
    context.advance();
  }
  return {
    type: "BreakStatement",
  };
}

function parseContinueStatement(context: IParserContext): StatementNode {
  context.consume("CONTINUE", "Expected 'continue' keyword");
  if (context.peek().type === "SEMICOLON") {
    context.advance();
  }
  return {
    type: "ContinueStatement",
  };
}

function parseStopStatement(context: IParserContext): StatementNode {
  context.consume("STOP", "Expected 'stop' keyword");
  const reason = parseExpression(context);

  let value: ExpressionNode | undefined;
  if (context.peek().type === "COMMA") {
    context.advance();
    value = parseExpression(context);
  }

  if (context.peek().type === "SEMICOLON") {
    context.advance();
  }

  return {
    type: "StopStatement",
    reason,
    ...(value !== undefined ? { value } : {}),
  };
}
