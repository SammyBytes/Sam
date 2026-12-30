import {
  consume,
  expect,
  lookahead,
  match,
  peek,
  type FormatContext,
} from "./core";
import { formatTemplateLiteral } from "./templates";

/** Formats an expression without writing a line break. */
export function formatExpression(context: FormatContext): void {
  formatComparison(context);
}

function formatComparison(context: FormatContext): void {
  formatDefault(context);

  const token = peek(context);
  if (
    token.type === "EQUALS_EQUALS" ||
    token.type === "NOT_EQUALS" ||
    token.type === "LESS_THAN" ||
    token.type === "GREATER_THAN"
  ) {
    context.writer.space();
    consume(context, token.value);
    context.writer.space();
    formatDefault(context);
  }
}

function formatDefault(context: FormatContext): void {
  formatUnary(context);
  while (peek(context).type === "COALESCE") {
    context.writer.space();
    consume(context, "??");
    context.writer.space();
    formatUnary(context);
  }
}

function formatUnary(context: FormatContext): void {
  if (match(context, "NOT")) {
    context.writer.write("!");
    formatUnary(context);
    return;
  }

  formatMember(context);
}

function formatMember(context: FormatContext): void {
  formatPrimary(context);

  while (true) {
    if (match(context, "DOT")) {
      context.writer.write(".");
      consume(context);
      continue;
    }

    if (peek(context).type === "LPAREN") {
      formatArguments(context, "(", ")");
      continue;
    }

    break;
  }
}

function formatPrimary(context: FormatContext): void {
  const token = peek(context);

  switch (token.type) {
    case "STRING":
    case "NUMBER":
    case "DURATION":
    case "BOOLEAN":
    case "IDENTIFIER":
      formatName(context);
      return;
    case "LBRACKET":
      formatArray(context);
      return;
    case "TEMPLATE_HEAD":
      formatTemplateLiteral(context, formatExpression);
      return;
    case "USE":
      formatUse(context);
      return;
    case "CHECK":
      consume(context);
      context.writer.space();
      consume(context);
      return;
    case "ENV":
      consume(context);
      expect(context, "LPAREN");
      context.writer.write("(");
      consume(context);
      expect(context, "RPAREN");
      context.writer.write(")");
      return;
    default:
      throw new Error(
        `Formatter cannot format token ${token.type} at line ${token.line}, column ${token.column}`,
      );
  }
}

/** A name, or the contextual `call Name(...)`; the arguments follow as a member. */
function formatName(context: FormatContext): void {
  const word = consume(context);
  const next = peek(context);
  const followedBy = word.value === "call" || word.value === "publish" ? "IDENTIFIER" : word.value === "approve" ? "STRING" : undefined;
  if (next.type !== followedBy || next.line !== word.line) return;
  context.writer.space();
  consume(context);
  // the parenthesis of `approve "..." (value)` is not a call of the string
  if (followedBy === "STRING") context.writer.space();
}

function formatArguments(
  context: FormatContext,
  open: string,
  close: string,
): void {
  expect(context, open === "(" ? "LPAREN" : "LBRACKET");
  context.writer.write(open);

  if (peek(context).type !== "RPAREN" && peek(context).type !== "RBRACKET") {
    while (true) {
      // `field: value`, as tools and stores name their arguments
      if (lookahead(context, 1)?.type === "COLON") {
        consume(context);
        expect(context, "COLON");
        context.writer.write(": ");
      }
      formatExpression(context);
      if (!match(context, "COMMA")) break;
      context.writer.write(", ");
    }
  }

  expect(context, close === ")" ? "RPAREN" : "RBRACKET");
  context.writer.write(close);
}

function formatArray(context: FormatContext): void {
  consume(context, "[");
  if (peek(context).type !== "RBRACKET") {
    while (true) {
      formatExpression(context);
      if (!match(context, "COMMA")) break;
      context.writer.write(", ");
    }
  }
  expect(context, "RBRACKET");
  context.writer.write("]");
}

function formatUse(context: FormatContext): void {
  consume(context, "use");
  context.writer.space();

  if (match(context, "UNSAFE")) {
    context.writer.write("unsafe");
    context.writer.space();
  }

  consume(context);

  if (peek(context).type === "LESS_THAN") {
    expect(context, "LESS_THAN");
    context.writer.write("<");
    consume(context);
    expect(context, "GREATER_THAN");
    context.writer.write(">");
  }

  expect(context, "LPAREN");
  context.writer.write("(");
  formatExpression(context);
  expect(context, "RPAREN");
  context.writer.write(")");

  if (peek(context).value === "reads" && lookahead(context, 1)?.type === "LBRACKET") {
    context.writer.space();
    consume(context);
    context.writer.space();
    formatArray(context);
  }
}

/** Reads a type annotation: `string`, `string[]` or `"a" | "b"`. */
export function formatTypeAnnotation(context: FormatContext): void {
  if (peek(context).type === "STRING") {
    consume(context);
    while (match(context, "PIPE")) {
      context.writer.write(" | ");
      consume(context);
    }
  } else {
    consume(context);
  }

  while (peek(context).type === "LBRACKET") {
    consume(context, "[");
    expect(context, "RBRACKET");
    context.writer.write("]");
  }
}
