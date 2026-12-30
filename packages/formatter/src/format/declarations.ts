import {
  closeBrace,
  consume,
  endLine,
  expect,
  finish,
  isAtEnd,
  lookahead,
  match,
  openBrace,
  peek,
  prepare,
  type FormatContext,
} from "./core";
import { formatTypeAnnotation } from "./expressions";
import { formatBracedBody } from "./statements";

/** Formats a whole program, separating top-level declarations by one line. */
export function formatProgram(context: FormatContext): void {
  let emitted = false;

  if (peek(context).type === "EDITION") {
    formatEdition(context);
    emitted = true;
  }

  while (!isAtEnd(context)) {
    if (emitted) context.writer.blankLine();
    formatDeclaration(context);
    endLine(context);
    emitted = true;
  }

  finish(context);
}

function formatEdition(context: FormatContext): void {
  consume(context, "edition");
  context.writer.space();
  consume(context);
  endLine(context);
}

function formatDeclaration(context: FormatContext): void {
  const token = peek(context);

  switch (token.type) {
    case "SCHEMA":
      consume(context);
      context.writer.space();
      consume(context);
      formatBracedList(context, formatField);
      return;
    case "PROVIDER":
      consume(context);
      context.writer.space();
      consume(context);
      formatBracedList(context, formatProperty);
      return;
    case "AGENT":
      consume(context);
      context.writer.space();
      consume(context);
      formatBracedList(context, formatProperty);
      return;
    case "CHECK":
      consume(context);
      context.writer.space();
      consume(context);
      formatBracedList(context, formatProperty);
      return;
    case "PRIVATE":
    case "FLOW":
      formatFlow(context);
      return;
    case "IDENTIFIER":
      if (token.value === "api" && lookahead(context, 2).type === "LPAREN") {
        formatApi(context);
        return;
      }
      // Capability declaration: `vcs Name { ... }`.
      consume(context);
      context.writer.space();
      consume(context);
      formatBracedList(context, formatProperty);
      return;
    default:
      throw new Error(
        `Formatter cannot format declaration ${token.type} at line ${token.line}, column ${token.column}`,
      );
  }
}

function formatFlow(context: FormatContext): void {
  if (match(context, "PRIVATE")) {
    context.writer.write("private ");
  }

  expect(context, "FLOW");
  context.writer.write("flow ");
  consume(context);
  formatParams(context);
  formatBracedBody(context);
}

function formatApi(context: FormatContext): void {
  consume(context);
  context.writer.space();
  consume(context);
  formatParams(context);
  formatBracedList(context, formatProperty);
}

/** `(name: type, ...)`, shared by `flow` and `api`. */
function formatParams(context: FormatContext): void {
  expect(context, "LPAREN");
  context.writer.write("(");

  if (peek(context).type !== "RPAREN") {
    while (true) {
      consume(context);
      expect(context, "COLON");
      context.writer.write(": ");
      formatTypeAnnotation(context);
      if (!match(context, "COMMA")) break;
      context.writer.write(", ");
    }
  }

  expect(context, "RPAREN");
  context.writer.write(")");
}

function formatBracedList(
  context: FormatContext,
  entry: (context: FormatContext) => void,
): void {
  openBrace(context);

  while (!isAtEnd(context) && peek(context).type !== "RBRACE") {
    entry(context);
    prepare(context);
    match(context, "COMMA");
    if (peek(context).type !== "RBRACE") context.writer.write(",");
    endLine(context);
  }

  closeBrace(context);
}

function formatField(context: FormatContext): void {
  consume(context);
  expect(context, "COLON");
  context.writer.write(": ");
  formatTypeAnnotation(context);
  // a name is followed by ':', the mark is not
  while (["sensitive", "unique", "optional"].includes(peek(context).value) && lookahead(context, 1)?.type !== "COLON") {
    context.writer.write(" ");
    consume(context);
  }
}

function formatProperty(context: FormatContext): void {
  consume(context);

  if (peek(context).type === "LBRACE") {
    formatBracedList(context, formatProperty);
    return;
  }

  expect(context, "COLON");
  context.writer.write(": ");
  formatValue(context);
}

function formatValue(context: FormatContext): void {
  const token = peek(context);

  switch (token.type) {
    case "LBRACKET":
      formatInlineList(context);
      return;
    case "LBRACE":
      formatBracedList(context, formatProperty);
      return;
    case "ENV":
      consume(context);
      expect(context, "LPAREN");
      context.writer.write("(");
      consume(context);
      expect(context, "RPAREN");
      context.writer.write(")");
      return;
    case "STRING":
    case "NUMBER":
    case "DURATION":
    case "BOOLEAN":
    case "IDENTIFIER":
      consume(context);
      return;
    default:
      throw new Error(
        `Formatter cannot format value ${token.type} at line ${token.line}, column ${token.column}`,
      );
  }
}

function formatInlineList(context: FormatContext): void {
  consume(context, "[");

  if (peek(context).type !== "RBRACKET") {
    while (true) {
      formatListItem(context);
      if (!match(context, "COMMA") || peek(context).type === "RBRACKET") break;
      context.writer.write(", ");
    }
  }

  expect(context, "RBRACKET");
  context.writer.write("]");
}

/** One value, `server.tool`, or a tool marked `mut`. */
function formatListItem(context: FormatContext): void {
  const first = peek(context);
  consume(context);
  if (match(context, "DOT")) {
    context.writer.write(".");
    consume(context);
  } else if (first.value === "mut" && first.type === "IDENTIFIER" && !["COMMA", "RBRACKET"].includes(peek(context).type)) {
    context.writer.space();
    consume(context);
  }
}
