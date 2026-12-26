import { describe, expect, test } from "bun:test";
import { headerParams, headerValue, paramHeaders } from "./headers";

const schema = (properties: object) => ({ type: "object", properties }) as Record<string, unknown>;
const marked = (type: string, header: string) => ({ type, "x-mcp-header": header });

describe("arguments repeated as headers", () => {
  test("follows the annotations, nested ones too, and leaves absent values out", () => {
    const params = headerParams(
      schema({ owner: marked("string", "owner"), on: marked("boolean", "On"), at: schema({ page: marked("integer", "Page") }), no: marked("string", "No") }),
    )!;

    expect(paramHeaders(params, { owner: "Sam", on: false, at: { page: 7 }, no: null })).toEqual({
      "mcp-param-owner": "Sam",
      "mcp-param-On": "false",
      "mcp-param-Page": "7",
    });
  });

  test.each([
    ["Hello, 世界", "=?base64?SGVsbG8sIOS4lueVjA==?="],
    [" padded ", "=?base64?IHBhZGRlZCA=?="],
    ["line1\nline2", "=?base64?bGluZTEKbGluZTI=?="],
    ["=?base64?literal?=", "=?base64?PT9iYXNlNjQ/bGl0ZXJhbD89?="],
    ["us-west1", "us-west1"],
  ])("writes %j as %j", (value, header) => {
    expect(headerValue(value)).toBe(header);
  });

  test.each([
    schema({ a: marked("number", "A") }),
    schema({ a: marked("string", "has space") }),
    schema({ a: marked("string", "Same"), b: marked("string", "same") }),
    schema({ a: { type: "array", items: marked("string", "A") } }),
  ])("rejects an invalid annotation: %j", (invalid) => {
    expect(headerParams(invalid)).toBeUndefined();
  });
});
