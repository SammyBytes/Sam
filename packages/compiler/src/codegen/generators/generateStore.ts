import type { StoreNode } from "../../parser/ast";

/** Variable that holds a `store` declaration. `$` keeps it apart from any name a program can write. */
export function storeVariableName(name: string): string {
  return `store$${name}`;
}

export function generateStore(node: StoreNode): string {
  const { name, provider, schema, keep, unique, path, keyEnv } = node;
  const fields = [
    `name: ${JSON.stringify(name)}`,
    `provider: ${JSON.stringify(provider)}`,
    `schema: ${schema}Schema`,
    ...(keep === undefined ? [] : [`keep: ${keep}`]),
    ...(unique === undefined ? [] : [`unique: ${JSON.stringify(unique)}`]),
    ...(path === undefined ? [] : [`path: ${JSON.stringify(path)}`]),
    ...(keyEnv === undefined ? [] : [`keyEnv: ${JSON.stringify(keyEnv)}`]),
  ];
  return `const ${storeVariableName(name)} = defineStore({ ${fields.join(", ")} });`;
}
