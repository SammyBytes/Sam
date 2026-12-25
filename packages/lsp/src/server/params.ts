/** Reading what a client sends: nothing in it is trusted to have the right shape. */
import { ErrorCode, type Position } from "../protocol";

/** A failure the client is told about with its own code. */
export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

export function readUri(params: unknown): string {
  const record = requireRecord(params);
  const textDocument = requireRecord(record.textDocument);
  return requireString(textDocument.uri, "textDocument.uri");
}

export function readNewName(params: unknown): string {
  const record = requireRecord(params);
  return requireString(record.newName, "newName");
}

export function readIncludeDeclaration(params: unknown): boolean {
  const record = requireRecord(params);
  const context = record.context;
  if (!isRecord(context)) return true;
  return context.includeDeclaration !== false;
}

export function readPosition(params: unknown): Position {
  const record = requireRecord(params);
  const position = requireRecord(record.position);
  const line = position.line;
  const character = position.character;
  if (
    typeof line !== "number" ||
    !Number.isInteger(line) ||
    line < 0 ||
    typeof character !== "number" ||
    !Number.isInteger(character) ||
    character < 0
  ) {
    throw new RpcError(
      ErrorCode.InvalidParams,
      "position must have non-negative integer line and character",
    );
  }
  return { line, character };
}

export function requireRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new RpcError(ErrorCode.InvalidParams, "Expected an object");
  }
  return value;
}

export function requireString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    throw new RpcError(ErrorCode.InvalidParams, `Missing ${path}`);
  }
  return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validRequestId(value: unknown): string | number | undefined {
  return typeof value === "string" || typeof value === "number"
    ? value
    : undefined;
}
