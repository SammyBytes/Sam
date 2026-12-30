import type { SchemaNode, TypeAnnotation } from "../../parser/ast";

const TYPE_MAPPING: Record<string, string> = {
  string: "z.string()",
  number: "z.number()",
  boolean: "z.boolean()",
};

function emitZodType(type: TypeAnnotation, keyed: ReadonlySet<string>): string {
  if (type.kind === "ArrayType") {
    const list = `z.array(${emitZodType(type.elementType, keyed)})`;
    // the items of a list cannot repeat a field their schema declares unique
    return type.elementType.kind === "BaseType" && keyed.has(type.elementType.name) ? `sam$distinct(${list})` : list;
  }

  if (type.kind === "EnumType") {
    return `z.enum(${JSON.stringify(type.values)})`;
  }

  return Object.hasOwn(TYPE_MAPPING, type.name) ? TYPE_MAPPING[type.name]! : `${type.name}Schema`;
}

export function generateSchema(schemaNode: SchemaNode, keyed: ReadonlySet<string> = new Set()): string {
  const fieldsCode = schemaNode.fields
    .map((field) => {
      let zodType = emitZodType(field.fieldType, keyed);
      // innermost, so the marks below sit on the field itself
      if (field.optional) zodType = `${zodType}.nullish()`;
      if (field.unique) zodType = `sam$unique(${zodType})`;
      if (field.sensitive) zodType = `sensitive(${zodType})`;
      return `  ${field.name}: ${zodType},`;
    })
    .join("\n");

  const schemaConst = `export const ${schemaNode.name}Schema = z.object({\n${fieldsCode}\n});`;
  const typeExport = `export type ${schemaNode.name} = z.infer<typeof ${schemaNode.name}Schema>;`;

  return `${schemaConst}\n\n${typeExport}`;
}
