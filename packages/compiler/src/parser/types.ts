import type { Token, TokenType } from "../lexer/tokens";
import type { SamEdition } from "./ast";

export interface IParserContext {
  peek(): Token;
  /** The token after `peek()`. */
  peekNext(): Token | undefined;
  advance(): Token;
  previous(): Token;
  isAtEnd(): boolean;
  consume(type: TokenType, errorMessage: string): Token;
  /** Names declared with `mcp`, so `name.tool(...)` is read as a tool call. */
  readonly stores: ReadonlySet<string>;
  readonly mcpServers: ReadonlySet<string>;
  readonly edition: SamEdition; // The edition of the Sam language being used
}
