import { describe, expect, test } from "bun:test";
import { formatSource } from "../index";

describe("formatting api", () => {
  test("lays out a declaration and a call, and keeps `call` usable as a name", () => {
    const source = `api Get(id:string){method:"GET",base_url:env("U"),path:"/{id}"}
flow main(call:string){let r=call Get(call)  return r}`;

    const once = formatSource(source);

    expect(once).toContain('api Get(id: string) {\n  method: "GET",\n  base_url: env("U"),');
    expect(once).toContain("let r = call Get(call)");
    expect(formatSource(once)).toBe(once);
  });
});

test("keeps the sensitive mark", () => {
  expect(formatSource("schema C{id:string,account:string sensitive}")).toContain("account: string sensitive\n");
});
