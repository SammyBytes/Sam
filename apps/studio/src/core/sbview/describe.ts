// What a person changed, said by step and field with the value before and after: no code to read. Pure.
import { target, type Changes, type Name } from "./edit";
import { callAt, messageAt, plain, type Block } from "./message";
import { rightsOf, type Rights } from "./rights";
import { named, shapeOf } from "./shape";
import { TYPES, type Field } from "../schema";
import { tr } from "../../i18n";

type Ast = { type: string; [key: string]: any };

/** `who` is the step's name, or empty for a question to the person. */
export type Changed = { who: string; what: Name | "added"; before: string; after: string };

/** Each field with its type, one to a line. */
const listed = (fields: Field[]): string => fields.map((f) => `${f.name}: ${TYPES.find((t) => t.id === f.type)!.label}${f.list ? " []" : ""}${f.private ? ` · ${tr("private")}` : ""}`).join("\n");

const mayDo = (r: Rights | null): string => (!r ? "" : [tr("can-read"), r.writes && tr("can-write"), r.writes && r.commands && tr("can-run"), r.web && tr("can-web")].filter(Boolean).join("\n"));

const said = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

export function describe(program: Ast, changes: Changes): Changed[] {
  return Object.entries(changes).flatMap(([key, value]): Changed[] => {
    const [id, what] = key.split("|") as [string, Name];
    const [kind, ...rest] = id.split(":");
    const name = rest.join(":");
    if (kind === "schema") return [{ who: name, what, before: listed(shapeOf(program, name) ?? []), after: listed(named(JSON.parse(String(value)) as Field[])) }];
    if (what === "rights") return [{ who: name, what, before: mayDo(rightsOf(program, name)), after: mayDo(JSON.parse(String(value)) as Rights) }];
    if (kind === "use") {
      const was = messageAt(program, name);
      return [{ who: callAt(program, name)?.agentName ?? "", what, before: was ? plain(was.blocks) : "", after: plain(JSON.parse(String(value)) as Block[]) }];
    }
    const step = { type: "step", id: "", key: "", kind, name, spot: name, details: [] } as Parameters<typeof target>[1];
    const field = target(program, step)?.fields.find((f) => f.name === what);
    return [{ who: kind === "approve" ? "" : name, what, before: said(field?.value), after: said(value) }];
  });
}
