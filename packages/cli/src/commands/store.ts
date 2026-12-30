/** `sam store`: what a program keeps, for the person who has to see or delete it. */
import { loadStoreConfig } from "@sam-lang/analysis";
import { Parser, tokenize, type ProgramNode, type FieldNode, type SchemaNode, type StoreNode, type TypeAnnotation } from "@sam-lang/compiler";
import { createStores, mapSensitive, sam$unique, sensitive, storeLocation, type StoreDefinition, type Stores } from "@sam-lang/runtime";
import { defineCommand } from "citty";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { ExitCode } from "../exitCodes";

const file = { type: "positional", required: true, description: "The .sb program that declares the store" } as const;
const name = { type: "positional", required: true, description: "Name of the store" } as const;
const reveal = { type: "boolean", description: "Print private values instead of ***" } as const;

const list = defineCommand({
  meta: { name: "list", description: "Show the stores of a program and how many records each keeps" },
  args: { file },
  run: ({ args }) =>
    withProgram(args.file, ({ program, stores, location }) => {
      for (const node of program.body) {
        if (node.type !== "StoreDeclaration") continue;
        const path = location(node);
        if (path === undefined) console.log(`${node.name}: memory, nothing is kept between runs`);
        else if (!existsSync(path)) console.log(`${node.name}: empty (${path} does not exist)`);
        else console.log(`${node.name}: ${unwrap(stores.count(definitionOf(node, program)))} of ${node.keep} records in ${path}`);
      }
    }),
});

const show = defineCommand({
  meta: { name: "show", description: "Print the newest records of a store" },
  args: { file, name, limit: { type: "string", default: "20", description: "How many" }, reveal },
  run: ({ args }) => {
    const limit = Number(args.limit);
    if (!Number.isInteger(limit) || limit < 1) fail("--limit takes a whole number from 1.", ExitCode.Usage);
    return print(args.file, args.name, args.reveal, limit);
  },
});

const exported = defineCommand({
  meta: { name: "export", description: "Print every record of a store, one JSON object per line" },
  args: { file, name, reveal },
  run: ({ args }) => print(args.file, args.name, args.reveal),
});

const remove = defineCommand({
  meta: { name: "delete", description: "Delete records; all of them without --where, even if they can no longer be read" },
  args: {
    file,
    name,
    where: { type: "string", description: "Only those with field=value" },
    yes: { type: "boolean", description: "Do not ask" },
  },
  run: ({ args }) =>
    withProgram(args.file, ({ program, stores, location }) => {
      const node = find(program, args.name);
      const path = location(node);
      if (path === undefined || !existsSync(path)) return console.log("Nothing is kept.");
      const definition = definitionOf(node, program);
      const where = args.where === undefined ? undefined : filter(args.where, node, program);
      if (!args.yes) {
        if (!process.stdin.isTTY) fail("Pass --yes to delete without a terminal to confirm in.", ExitCode.Usage);
        if (!confirm(`Delete ${where ? `the records with ${args.where}` : "every record"} of '${node.name}'?`)) return console.log("Nothing was deleted.");
      }
      console.log(`Deleted ${unwrap(stores.remove(definition, where))} record(s).`);
    }),
});

export default defineCommand({
  meta: { name: "store", description: "See and delete the records a program keeps" },
  subCommands: { list, show, export: exported, delete: remove },
});

async function print(path: string, store: string, revealed: boolean | undefined, limit?: number): Promise<void> {
  await withProgram(path, ({ program, stores, location }) => {
    const node = find(program, store);
    const file = location(node);
    if (file === undefined || !existsSync(file)) return;
    const definition = definitionOf(node, program);
    for (const record of unwrap(stores.all(definition)).slice(0, limit)) {
      console.log(JSON.stringify(revealed ? record : mapSensitive(definition.schema, record, () => "***")));
    }
  });
}

interface Opened {
  program: ProgramNode;
  stores: Stores;
  /** The file of a store, or `undefined` in memory. */
  location(node: StoreNode): string | undefined;
}

async function withProgram(path: string, work: (opened: Opened) => unknown): Promise<void> {
  let stores: Stores | undefined;
  try {
    const source = await Bun.file(path).text();
    const program = new Parser(tokenize(source)).parse();
    const workspace = dirname(resolve(path));
    const policy = await loadStoreConfig(workspace);
    stores = createStores({ workspace, policy });
    await work({ program, stores, location: (node) => (node.provider === "memory" ? undefined : storeLocation(node, workspace, policy?.directory)) });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error), ExitCode.Compile);
  } finally {
    stores?.close();
  }
}

function fail(message: string, code: number): never {
  console.error(message);
  process.exit(code);
}

function unwrap<T>(result: { ok: boolean; value?: T; error?: { message: string } }): T {
  if (!result.ok) fail(result.error!.message, ExitCode.Internal);
  return result.value as T;
}

function find(program: ProgramNode, store: string): StoreNode {
  const node = program.body.find((item): item is StoreNode => item.type === "StoreDeclaration" && item.name === store);
  return node ?? fail(`This program declares no store '${store}'.`, ExitCode.Usage);
}

const schemasOf = (program: ProgramNode): Map<string, SchemaNode> =>
  new Map(program.body.flatMap((node) => (node.type === "SchemaDeclaration" ? [[node.name, node] as const] : [])));

/** The store as the generated program would declare it. */
function definitionOf(node: StoreNode, program: ProgramNode): StoreDefinition {
  const schemas = schemasOf(program);
  const marked = (field: FieldNode): z.ZodTypeAny => {
    const inner = field.optional ? value(field.fieldType).nullish() : value(field.fieldType);
    const keyed = field.unique ? sam$unique(inner) : inner;
    return field.sensitive ? sensitive(keyed) : keyed;
  };
  const object = (schema: SchemaNode): z.ZodTypeAny =>
    z.object(Object.fromEntries(schema.fields.map((field) => [field.name, marked(field)])));
  const value = (type: TypeAnnotation): z.ZodTypeAny => {
    if (type.kind === "ArrayType") return z.array(value(type.elementType));
    if (type.kind === "EnumType") return z.enum(type.values as [string, ...string[]]);
    if (type.name === "string") return z.string();
    if (type.name === "number") return z.number();
    if (type.name === "boolean") return z.boolean();
    return object(schemas.get(type.name)!);
  };
  const { name, provider, keep, path, keyEnv } = node;
  return { name, provider, keep, path, keyEnv, schema: object(schemas.get(node.schema)!) };
}

/** `field=value`, with the value read as the type of the field. */
function filter(text: string, node: StoreNode, program: ProgramNode): Record<string, unknown> {
  const at = text.indexOf("=");
  const field = schemasOf(program).get(node.schema)!.fields.find((item) => item.name === text.slice(0, at));
  if (at < 1 || !field) fail(`--where takes field=value, with a field of '${node.schema}'.`, ExitCode.Usage);
  const raw = text.slice(at + 1);
  const type = field.fieldType.kind === "BaseType" ? field.fieldType.name : field.fieldType.kind;
  if (type === "number" && raw.trim() !== "" && Number.isFinite(Number(raw))) return { [field.name]: Number(raw) };
  if (type === "boolean" && (raw === "true" || raw === "false")) return { [field.name]: raw === "true" };
  if (type === "string" || type === "EnumType") return { [field.name]: raw };
  return fail(`'${raw}' cannot be compared with '${field.name}'.`, ExitCode.Usage);
}
