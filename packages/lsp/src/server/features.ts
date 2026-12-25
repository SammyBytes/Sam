/** One entry per language request. A new feature is a new line in `FEATURES`. */
import { buildSemanticModel, Parser, tokenize, type ProgramNode } from "@sam-lang/compiler";
import { isDiagnosticError } from "@sam-lang/diagnostics";
import { formatSource } from "@sam-lang/formatter";
import { completionAt } from "../completion";
import { fullDocumentRange } from "../convert";
import { definitionAt, isValidIdentifier, prepareRenameAt, referencesAt, renameAt } from "../navigation";
import { ErrorCode, type CompletionList, type TextEdit } from "../protocol";
import { documentSymbols, semanticHoverAt } from "../symbols";
import { readIncludeDeclaration, readNewName, readPosition, readUri, RpcError } from "./params";

type Texts = ReadonlyMap<string, { text: string }>;
type Feature = (documents: Texts, params: unknown) => unknown;

export const FEATURES: ReadonlyMap<string, Feature> = new Map<string, Feature>([
  ["textDocument/documentSymbol", onProgram([], () => documentSymbols)],
  ["textDocument/hover", onProgram(null, (params) => {
    const position = readPosition(params);
    return (program) => semanticHoverAt(program, buildSemanticModel(program), position);
  })],
  ["textDocument/definition", onProgram(null, (params, uri) => {
    const position = readPosition(params);
    return (program) => definitionAt(buildSemanticModel(program), uri, position);
  })],
  ["textDocument/references", onProgram([], (params, uri) => {
    const position = readPosition(params);
    return (program) => referencesAt(buildSemanticModel(program), uri, position, readIncludeDeclaration(params));
  })],
  ["textDocument/rename", onProgram(null, (params, uri) => {
    const position = readPosition(params);
    const newName = readNewName(params);
    if (!isValidIdentifier(newName)) throw new RpcError(ErrorCode.InvalidParams, `Invalid identifier: ${newName}`);
    return (program) => renameAt(buildSemanticModel(program), uri, position, newName);
  })],
  ["textDocument/prepareRename", onProgram(null, (params) => {
    const position = readPosition(params);
    return (program) => prepareRenameAt(buildSemanticModel(program), position);
  })],
  ["textDocument/completion", complete],
  ["textDocument/formatting", format],
]);

/**
 * A feature that needs a program. `read` takes the parameters first, so a bad
 * request fails even when there is nothing to answer about.
 */
function onProgram(empty: unknown, read: (params: unknown, uri: string) => (program: ProgramNode) => unknown): Feature {
  return (documents, params) => {
    const uri = readUri(params);
    const answer = read(params, uri);
    const document = documents.get(uri);
    const program = document ? parseForTools(document.text) : null;
    return program ? answer(program) : empty;
  };
}

/** Completion also works while the document does not parse. */
function complete(documents: Texts, params: unknown): CompletionList {
  const uri = readUri(params);
  const position = readPosition(params);
  const document = documents.get(uri);
  if (!document) return { isIncomplete: false, items: [] };
  return completionAt(document.text, position, parseForTools(document.text));
}

function format(documents: Texts, params: unknown): TextEdit[] | null {
  const document = documents.get(readUri(params));
  if (!document) return null;

  let formatted: string;
  try {
    formatted = formatSource(document.text);
  } catch (error) {
    if (isDiagnosticError(error)) return null;
    throw error;
  }
  if (formatted === document.text) return [];
  return [{ range: fullDocumentRange(document.text), newText: formatted }];
}

function parseForTools(text: string): ProgramNode | null {
  try {
    return new Parser(tokenize(text)).parseOnly();
  } catch (error) {
    if (isDiagnosticError(error)) return null;
    throw error;
  }
}
