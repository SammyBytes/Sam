// What a flow file declares, as a person would list it: the providers (and the environment variables they read),
// the agents (how each runs) and the schemas (the shape of their answers). Read from sam's AST, never from the text.

type Value = { type?: string; value?: unknown };
type Node = {
  type: string;
  name: string;
  properties?: { name: string; value: Value }[];
  fields?: { name: string; fieldType?: { name?: string } }[];
};

export type LibraryProvider = { name: string; vars: string[]; agents: string[] };
export type LibraryAgent = { name: string; runs: "runner" | "provider"; via: string; model: string | null };
export type LibrarySchema = { name: string; fields: { name: string; type: string }[] };
export type Library = { providers: LibraryProvider[]; agents: LibraryAgent[]; schemas: LibrarySchema[]; checks: string[] };

const text = (value: Value | undefined): string | null => (value && (typeof value.value === "string" || typeof value.value === "number") ? String(value.value) : null);
const prop = (node: Node, name: string) => node.properties?.find((p) => p.name === name)?.value;

export function libraryOf(ast: { body: Node[] }): Library {
  const agents = ast.body.filter((n) => n.type === "AgentDeclaration").map((agent): LibraryAgent => {
    const provider = text(prop(agent, "provider"));
    return { name: agent.name, runs: provider ? "provider" : "runner", via: provider ?? text(prop(agent, "runner")) ?? "", model: text(prop(agent, "model")) };
  });
  return {
    providers: ast.body.filter((n) => n.type === "ProviderDeclaration").map((p) => ({
      name: p.name,
      vars: (p.properties ?? []).filter((x) => x.value.type === "EnvLiteral").map((x) => String(x.value.value)),
      agents: agents.filter((a) => a.runs === "provider" && a.via === p.name).map((a) => a.name),
    })),
    agents,
    checks: ast.body.filter((n) => n.type === "CheckDeclaration").map((n) => n.name),
    schemas: ast.body.filter((n) => n.type === "SchemaDeclaration").map((s) => ({ name: s.name, fields: (s.fields ?? []).map((f) => ({ name: f.name, type: f.fieldType?.name ?? "" })) })),
  };
}
