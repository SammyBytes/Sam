import { syntaxError } from "@sam-lang/diagnostics";
import type { Token, TokenType } from "../lexer/tokens";
import {
  DEFAULT_EDITION,
  SUPPORTED_EDITIONS,
  type ASTNode,
  type ProgramNode,
  type SamEdition,
} from "./ast";
import { parseAgent } from "./parsers/agent";
import { parseApi } from "./parsers/parseApi";
import { parseCapability } from "./parsers/capability";
import { parseCheck } from "./parsers/parseCheck";
import { parseMcp } from "./parsers/mcp/parseMcp";
import { parseFlow } from "./parsers/parseFlow";
import { parseProvider } from "./parsers/parseProvider";
import { parseStore } from "./parsers/parseStore";
import { parseSchema } from "./parsers/parseSchema";
import type { IParserContext } from "./types";
import { validateProgram } from "./validators/validator";

export * from "./ast";
export * from "./catalog";
export { validateProgram } from "./validators/validator";

/** Read ahead: a flow may come before the declaration it uses. */
function declaredNames(tokens: Token[], word: "mcp" | "store"): Set<string> {
  const names = new Set<string>();
  tokens.forEach((token, index) => {
    const next = tokens[index + 1];
    if (token.value === word && next?.type === "IDENTIFIER" && tokens[index + 2]?.type === "LBRACE") names.add(next.value);
  });
  return names;
}

export class Parser implements IParserContext {
  private tokens: Token[];
  private current: number;
  public edition: SamEdition;
  readonly mcpServers: ReadonlySet<string>;
  readonly stores: ReadonlySet<string>;

  constructor(tokens: Token[], edition: SamEdition = DEFAULT_EDITION) {
    this.tokens = tokens;
    this.edition = edition;
    this.current = 0;
    this.mcpServers = declaredNames(tokens, "mcp");
    this.stores = declaredNames(tokens, "store");
  }

  public peekNext(): Token | undefined {
    return this.tokens[this.current + 1];
  }

  public peek(): Token {
    return (
      this.tokens[this.current] || {
        type: "EOF",
        value: "",
        line: -1,
        column: -1,
      }
    );
  }

  public advance(): Token {
    if (!this.isAtEnd()) {
      this.current++;
    }
    return (
      this.tokens[this.current - 1] || {
        type: "EOF",
        value: "",
        line: -1,
        column: -1,
      }
    );
  }
  isAtEnd(): boolean {
    return this.current >= this.tokens.length || this.peek().type === "EOF";
  }
  public previous(): Token {
    return (
      this.tokens[this.current - 1] || {
        type: "EOF",
        value: "",
        line: -1,
        column: -1,
      }
    );
  }
  public consume(type: TokenType, errorMessage: string): Token {
    const token = this.peek();
    if (token.type === type) {
      this.advance();
      return token;
    }
    syntaxError(
      `SyntaxError: ${errorMessage} at line ${token.line}, column ${token.column}`,
    );
  }

  /**
   * Parses the token stream and runs semantic validation.
   *
   * @remarks
   * Equivalent to {@link parseOnly} followed by {@link validateProgram}. Most
   * callers want this. Editors that need a partial AST for invalid programs
   * should call `parseOnly()` and validate separately.
   */
  public parse(): ProgramNode {
    const program = this.parseOnly();
    validateProgram(program);
    return program;
  }

  /**
   * Parses the token stream without semantic validation.
   *
   * @remarks
   * Syntax errors still throw `DiagnosticError`. Semantic rules such as
   * duplicate declarations, undeclared types and unknown references are not
   * checked; call `validateProgram` on the result when they are needed.
   */
  public parseOnly(): ProgramNode {
    const body: ASTNode[] = [];

    // The edition directive, when present, must be the first token.
    this.edition =
      this.peek().type === "EDITION"
        ? this.parseHeaderEdition()
        : DEFAULT_EDITION;

    while (!this.isAtEnd()) {
      const token = this.peek();

      switch (token.type) {
        case "EDITION":
          syntaxError(
            `SyntaxError: 'edition' directive must appear only once at the top of the file (line ${token.line}, column ${token.column})`,
          );
        case "SCHEMA":
          body.push(parseSchema(this));
          break;
        case "AGENT":
          body.push(parseAgent(this));
          break;
        case "FLOW":
        case "PRIVATE":
          body.push(parseFlow(this));
          break;
        case "PROVIDER":
          body.push(parseProvider(this));
          break;
        case "CHECK":
          body.push(parseCheck(this));
          break;
        case "IDENTIFIER":
          if (this.isApiDeclaration()) {
            body.push(parseApi(this));
            break;
          }
          // before capabilities, which share the shape
          if (this.peek().value === "mcp" && this.isCapabilityDeclaration()) {
            body.push(parseMcp(this));
            break;
          }
          if (this.peek().value === "store" && this.isCapabilityDeclaration()) {
            body.push(parseStore(this));
            break;
          }
          if (this.isCapabilityDeclaration()) {
            body.push(parseCapability(this));
            break;
          }
          syntaxError(
            `SyntaxError: Unexpected token '${token.value}' at line ${token.line}, column ${token.column}`,
          );
        default:
          syntaxError(
            `SyntaxError: Unexpected token '${token.value}' at line ${token.line}, column ${token.column}`,
          );
      }
    }

    return {
      type: "Program",
      edition: this.edition,
      body,
    };
  }

  /** `api Name(`. The word is contextual, so it stays usable as a name. */
  private isApiDeclaration(): boolean {
    const word = this.tokens[this.current];
    return word?.value === "api" && this.tokens[this.current + 1]?.type === "IDENTIFIER" && this.tokens[this.current + 2]?.type === "LPAREN";
  }

  /**
   * Detects `IDENT IDENT {` at the top level, the shape of a capability
   * declaration. The kind itself is validated by `parseCapability`.
   */
  private isCapabilityDeclaration(): boolean {
    const kind = this.tokens[this.current];
    const name = this.tokens[this.current + 1];
    const brace = this.tokens[this.current + 2];
    return (
      kind?.type === "IDENTIFIER" &&
      name?.type === "IDENTIFIER" &&
      brace?.type === "LBRACE"
    );
  }

  /** Consumes `edition "<year>"`; the caller has already checked the token. */
  private parseHeaderEdition(): SamEdition {
    this.advance(); // Consume the "EDITION" token
    const editionValueToken = this.consume(
      "STRING",
      'Expected a string value for the edition (e.g., edition "2026")',
    );

    const editionValue = editionValueToken.value;
    if (!SUPPORTED_EDITIONS.includes(editionValue as SamEdition)) {
      syntaxError(
        `SyntaxError: Unsupported edition '${editionValue}' at line ${editionValueToken.line}, column ${editionValueToken.column}. Supported editions: ${SUPPORTED_EDITIONS.join(", ")}`,
      );
    }
    return editionValue as SamEdition;
  }
}
