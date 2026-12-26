import {
  closeBrace,
  consume,
  endLine,
  expect,
  isAtEnd,
  match,
  openBrace,
  peek,
  prepare,
  type FormatContext,
} from "./core";
import { formatExpression } from "./expressions";

/** Formats `{ ... }` with one statement per line. */
export function formatBracedBody(context: FormatContext): void {
  openBrace(context);

  let first = true;
  while (!isAtEnd(context) && peek(context).type !== "RBRACE") {
    if (!first) preserveBlankLine(context);
    formatStatement(context);
    first = false;
  }

  closeBrace(context);
}

/** Preserves one blank line when the source used at least one. */
function preserveBlankLine(context: FormatContext): void {
  const next =
    context.trivia[context.triviaIndex] ?? peek(context);
  if (next.line - context.lastLine > 1) context.writer.blankLine();
}

/** Formats one flow statement and ends its line. */
export function formatStatement(context: FormatContext): void {
  const token = peek(context);

  switch (token.type) {
    case "LET":
      formatLet(context);
      break;
    case "IF":
      formatIf(context);
      break;
    case "RETURN":
      formatReturn(context);
      break;
    case "FOR":
      formatFor(context);
      break;
    case "YIELD":
      consume(context);
      context.writer.space();
      formatExpression(context);
      break;
    case "BREAK":
    case "CONTINUE":
      consume(context);
      break;
    case "LOOP":
      formatLoop(context);
      break;
    case "STOP":
      formatStop(context);
      break;
    default:
      formatExpression(context);
      break;
  }

  if (peek(context).type === "QUESTION") consume(context);
  match(context, "SEMICOLON");
  endLine(context);
}

function formatLet(context: FormatContext): void {
  consume(context, "let");
  context.writer.space();
  consume(context);
  context.writer.write(" = ");
  expect(context, "EQUALS");

  if (peek(context).type === "FOR") {
    formatFor(context);
    return;
  }
  if (peek(context).type === "LOOP") {
    formatLoop(context);
    return;
  }

  formatExpression(context);
}

function formatIf(context: FormatContext): void {
  consume(context, "if");
  context.writer.space();
  consume(context, "(");
  formatExpression(context);
  expect(context, "RPAREN");
  context.writer.write(")");
  formatBracedBody(context);

  if (peek(context).type === "ELSE") {
    const trailing = prepare(context, peek(context));
    if (trailing) context.writer.newline();
    else context.writer.space();
    consume(context, "else");
    formatBracedBody(context);
  }
}

function formatReturn(context: FormatContext): void {
  consume(context, "return");

  if (
    peek(context).type !== "RBRACE" &&
    peek(context).type !== "EOF" &&
    peek(context).type !== "SEMICOLON"
  ) {
    context.writer.space();
    formatExpression(context);
  }
}

function formatFor(context: FormatContext): void {
  consume(context, "for");
  context.writer.space();
  consume(context);
  context.writer.space();
  expect(context, "IN");
  context.writer.write("in ");
  formatExpression(context);

  const next = peek(context);
  if (next.type === "IDENTIFIER" && next.value === "with") {
    context.writer.space();
    consume(context, "with");
    context.writer.space();
    consume(context, "{");
    context.writer.space();
    formatForOptions(context);
    expect(context, "RBRACE");
    context.writer.space();
    context.writer.write("}");
  }

  formatBracedBody(context);
}

function formatForOptions(context: FormatContext): void {
  let first = true;

  while (!isAtEnd(context) && peek(context).type !== "RBRACE") {
    if (!first) context.writer.space();
    consume(context);
    expect(context, "COLON");
    context.writer.write(": ");

    if (peek(context).type === "BOOLEAN") {
      consume(context);
    } else {
      formatExpression(context);
    }

    if (!match(context, "COMMA")) break;
    context.writer.write(",");
    first = false;
  }
}

function formatLoop(context: FormatContext): void {
  consume(context, "loop");
  context.writer.space();
  consume(context, "with");
  context.writer.space();
  consume(context, "{");
  context.writer.space();
  consume(context);
  expect(context, "COLON");
  context.writer.write(": ");
  formatExpression(context);
  expect(context, "RBRACE");
  context.writer.space();
  context.writer.write("}");
  formatBracedBody(context);
}

function formatStop(context: FormatContext): void {
  consume(context, "stop");
  context.writer.space();
  formatExpression(context);

  if (match(context, "COMMA")) {
    context.writer.write(", ");
    formatExpression(context);
  }
}

