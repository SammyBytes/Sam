// Ready-made answers, offered by what the person wants to get. Each one also says what it is good for afterwards.
import { type Field, field } from "./schema";
import { tr } from "../i18n";

export type Recipe = { id: "verdict" | "summary" | "score" | "tasks" | "classify"; fields: () => Field[] };

const why = () => field(tr("name-why"), "string");

export const RECIPES: Recipe[] = [
  { id: "verdict", fields: () => [field(tr("field-approved"), "boolean"), field(tr("name-problems"), "string", { list: true })] },
  { id: "summary", fields: () => [field(tr("name-title"), "string"), field(tr("name-summary"), "string")] },
  { id: "score", fields: () => [field(tr("name-score"), "number"), why()] },
  { id: "tasks", fields: () => [field(tr("name-tasks"), "string", { list: true })] },
  { id: "classify", fields: () => [field(tr("name-priority"), "choice", { options: [tr("level-high"), tr("level-mid"), tr("level-low")] }), why()] },
];
