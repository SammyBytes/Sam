import type { Token, TokenType } from "@sam-lang/compiler";
import { rawToken, type Trivia } from "./source";
import type { Writer } from "./writer";

/** Mutable cursor and output state shared by the formatting passes. */
export interface FormatContext {
  source: string;
  tokens: readonly Token[];
  trivia: readonly Trivia[];
  tokenIndex: number;
  triviaIndex: number;
  writer: Writer;
  lineStarts: readonly number[];
  /** Line of the most recently consumed token. */
  lastLine: number;
}

/** Returns the next token without consuming it. */
export function peek(context: FormatContext): Token {
  return (
    context.tokens[context.tokenIndex] ?? {
      type: "EOF",
      value: "",
      line: Number.MAX_SAFE_INTEGER,
      column: 1,
    }
  );
}

/** Whether the cursor reached the EOF token. */
export function isAtEnd(context: FormatContext): boolean {
  return peek(context).type === "EOF";
}

/** Returns the token at `offset` from the cursor without consuming it. */
export function lookahead(context: FormatContext, offset: number): Token {
  return (
    context.tokens[context.tokenIndex + offset] ?? {
      type: "EOF",
      value: "",
      line: Number.MAX_SAFE_INTEGER,
      column: 1,
    }
  );
}

/** Consumes and returns the next token. */
export function advance(context: FormatContext): Token {
  const token = peek(context);
  context.tokenIndex += 1;
  context.lastLine = token.line;
  return token;
}

/** Consumes the next token when it has the requested type. */
export function match(context: FormatContext, type: TokenType): boolean {
  if (peek(context).type !== type) return false;
  advance(context);
  return true;
}

/** Consumes the next token, failing when it has another type. */
export function expect(context: FormatContext, type: TokenType): Token {
  const token = peek(context);
  if (token.type !== type) {
    throw new Error(
      `Formatter expected ${type} at line ${token.line}, column ${token.column}`,
    );
  }
  return advance(context);
}

/** Raw source text for a token, preserving string and template escapes. */
export function rawOf(context: FormatContext, token: Token): string {
  return rawToken(context.source, context.lineStarts, token);
}

/**
 * Emits any trivia located before `token`.
 *
 * Standalone trivia starts its own line. Trailing trivia stays on the current
 * line so directives such as `@ignore(...)` keep following their value.
 *
 * @returns `true` when a trailing comment was appended to the current line.
 */
export function prepare(context: FormatContext, token = peek(context)): boolean {
  let trailingComment = false;

  while (context.triviaIndex < context.trivia.length) {
    const trivia = context.trivia[context.triviaIndex]!;
    if (
      trivia.line > token.line ||
      (trivia.line === token.line && trivia.column >= token.column)
    ) {
      break;
    }

    context.triviaIndex += 1;
    if (trivia.standalone) {
      if (context.writer.hasContent()) context.writer.newline();
      context.writer.write(trivia.text);
      context.writer.newline();
    } else {
      context.writer.space();
      context.writer.write(trivia.text);
      if (trivia.kind === "comment") trailingComment = true;
    }
  }

  return trailingComment;
}

/** Writes a token's raw text and consumes it. */
export function consume(context: FormatContext, text?: string): Token {
  const token = peek(context);
  prepare(context, token);
  context.writer.write(text ?? rawOf(context, token));
  return advance(context);
}

/** Writes a synthetic keyword and consumes the matching token. */
export function writeKeyword(context: FormatContext, text: string): void {
  consume(context, text);
}

/**
 * Ends the current line, first keeping trailing trivia on that line.
 *
 * Trivia is only emitted when it also precedes the next token. Compact input
 * such as `schema S{text:string}//done` puts every token and the comment on one
 * source line; without the lookahead the comment would be pulled onto the first
 * line the formatter closes instead of staying after the token it follows.
 */
export function endLine(context: FormatContext): void {
  const next = peek(context);

  while (context.triviaIndex < context.trivia.length) {
    const trivia = context.trivia[context.triviaIndex]!;
    if (trivia.standalone || trivia.line !== context.lastLine) break;
    const beforeNext =
      trivia.line < next.line ||
      (trivia.line === next.line && trivia.column < next.column);
    if (!beforeNext) break;
    context.triviaIndex += 1;
    context.writer.space();
    context.writer.write(trivia.text);
  }

  context.writer.newline();
}

/** Opens `{ ... }`, writing the space before the brace and a newline after. */
export function openBrace(context: FormatContext): void {
  context.writer.space();
  consume(context, "{");
  endLine(context);
  context.writer.indent();
}

/** Closes a block opened by {@link openBrace}. */
export function closeBrace(context: FormatContext): void {
  context.writer.dedent();
  consume(context, "}");
}

/** Emits trivia left after the last token, then finishes the document. */
export function finish(context: FormatContext): void {
  while (context.triviaIndex < context.trivia.length) {
    const trivia = context.trivia[context.triviaIndex]!;
    context.triviaIndex += 1;
    if (trivia.standalone) {
      if (context.writer.hasContent()) context.writer.newline();
      context.writer.write(trivia.text);
      context.writer.newline();
    } else {
      context.writer.space();
      context.writer.write(trivia.text);
    }
  }

  endLine(context);
}
