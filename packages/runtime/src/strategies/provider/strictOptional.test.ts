import { expect, test } from "bun:test";
import { z } from "zod";
import { OpenAICompatibleStrategy } from "./openaiCompatibleStrategy";

test("strict mode asks for an optional field as one that may be null", () => {
  const schema = z.object({ id: z.string(), note: z.string().nullish(), tags: z.array(z.object({ x: z.enum(["a"]).nullish() })).nullish() });
  const agent = { name: "A", model: "m" } as never;
  const provider = { name: "P", protocol: "openai-compatible", baseUrl: "https://example.com", strictSchema: true } as never;
  const request = new OpenAICompatibleStrategy().buildRequest(provider, agent, "hi", schema);
  const sent = JSON.stringify(request.body);

  expect(sent).not.toContain("nullable");
  expect(sent).toContain('"note":{"anyOf":[{"type":"string"},{"type":"null"}]}');
  expect(sent).toContain('"required":["id","note","tags"]');
  expect(sent).toContain('"required":["x"]');
});
