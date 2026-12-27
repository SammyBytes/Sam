// An "Call an API" card as `sam`'s `api` declaration and `call` statement.
import { schemaBlocks } from "../schema";
import { type Flow, type Step } from "../types";
import { apiKey, typeOfRef } from "./problems";
import { splitUrl } from "./url";

/** A string in the file. The lexer reads `\r` and `\uXXXX` as letters, so control characters are dropped. */
export const literal = (text: string): string => JSON.stringify(text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ""));

/** The schema of the answer, if asked for, and the declaration. The card must have no problem. */
export function apiDeclaration(flow: Flow, s: Step, block: string, blockOf: (id: string) => string): string[] {
  const { method, header, body } = s.api!;
  const url = splitUrl(s.api!.url)!;
  const params = url.refs.map((ref, i) => `p${i}: ${typeOfRef(flow, ref, blockOf)}`);
  if (body) params.push(`body: ${"ref" in body ? typeOfRef(flow, body.ref, blockOf) : "string"}`);
  const key = apiKey(s);
  const properties = [
    `method: ${literal(method)}`,
    `base_url: ${literal(url.baseUrl)}`,
    `path: ${literal(url.path)}`,
    ...(key ? [`token: env(${literal(key)})`] : []),
    ...(key && header ? [`token_header: ${literal(header)}`] : []),
    ...(body ? ["body: body"] : []),
    ...(s.fields.length ? [`returns: ${block}Answer`] : []),
  ];
  const answer = s.fields.length ? schemaBlocks(`${block}Answer`, s.fields) : [];
  return [...answer, `api ${block}(${params.join(", ")}) {`, properties.map((p) => `  ${p}`).join(",\n"), "}", ""];
}

/** The call, with the data it travels with; a failed one ends the flow with its error. */
export function apiCall(s: Step, block: string, value: string, ref: (name: string) => string, pad: string): string[] {
  const { body } = s.api!;
  const args = splitUrl(s.api!.url)!.refs.map(ref);
  if (body) args.push("ref" in body ? ref(body.ref) : literal(body.text));
  return [`${pad}let ${value} = call ${block}(${args.join(", ")})`, `${pad}if (!${value}.ok) {`, `${pad}  return ${value}`, `${pad}}`];
}
