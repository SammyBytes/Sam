import { describe, expect, test } from "bun:test";
import { formatSource } from "../index";

const SOURCE = `// the tracker
mcp Hub{url:"https://example.com/mcp",token:env("T"),
// only these
tools:[read,mut   write]}
agent A{runner:claude,workspace:".",capabilities:[Hub . read,Hub.other]}`;

describe("formatting mcp", () => {
  const once = formatSource(SOURCE);

  test("lays out mut tools and server.tool entries", () => {
    expect(once).toContain("mcp Hub {\n");
    expect(once).toContain('token: env("T"),');
    expect(once).toContain("tools: [read, mut write]");
    expect(once).toContain("capabilities: [Hub.read, Hub.other]");
  });

  test("keeps comments", () => {
    expect(once).toContain("// the tracker");
    expect(once).toContain("// only these");
  });

  test("changes nothing the second time", () => {
    expect(formatSource(once)).toBe(once);
  });
});
