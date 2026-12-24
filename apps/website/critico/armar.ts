// bun apps/website/critico/armar.ts  →  flow.json (open the folder in Sam Studio) and main.sb
import { emptyFlow } from "../../studio/src/core/presets";
import { field } from "../../studio/src/core/schema";
import { toSb } from "../../studio/src/core/sb";
import { problems } from "../../studio/src/core/rules";
import type { Flow, Step } from "../../studio/src/core/types";

const flow: Flow = JSON.parse(JSON.stringify(emptyFlow()));
flow.name = "Crítico de la web";
const base = flow.steps.start!;
base.name = "Página";
base.prompt = "Pega aquí el texto de la página";

const add = (id: string, more: Partial<Step>) => (flow.steps[id] = { ...structuredClone(base), id, prompt: "", fields: [], ...more } as Step);
const link = (from: string, to: string, out = "next") => flow.links.push({ from, out, to });
const agent = (id: string, name: string, x: number, prompt: string, fields: Step["fields"], y = base.y) =>
  add(id, { kind: "agent", name, x, y, prompt, fields, provider: "claude", model: "sonnet", budget: 0.5, icon: "" });

const text = `{${base.name}.${base.fields[0]!.name}}`;
const rules = "Sé duro y concreto. Cita las frases exactas. No modifiques archivos.";

agent("lector", "Lector nuevo", 320, `Eres gerente de una empresa y no sabes programar. Lee esta página y di qué entendiste que hace el producto y qué palabras no entendiste. ${rules}\n\n${text}`,
  [field("que_entendi", "string"), field("palabras_dificiles", "string", { list: true })]);
agent("neutral", "Vigía de marcas", 640, `El producto coordina agentes de cualquier proveedor. Señala las frases que hagan pensar que depende de una marca concreta o que recomienden a un competidor, y los nombres de ejemplo que no se entiendan sin contexto. ${rules}\n\n${text}`,
  [field("frases_que_atan", "string", { list: true }), field("nombres_confusos", "string", { list: true })]);
agent("editor", "Editor", 960, `Critica cómo está escrita esta página: frases de relleno, promesas vagas, tono técnico o que suene a máquina. ${rules}\n\n${text}`,
  [field("problemas", "string", { list: true })]);
agent("juez", "Juez", 1280, `Decide si la página se puede publicar. Solo apruébala si alguien que no programa la entiende, no parece atada a una marca y no tiene relleno.\nLo que entendió el lector: {Lector nuevo.que_entendi}\nPalabras difíciles: {Lector nuevo.palabras_dificiles}\nFrases que atan: {Vigía de marcas.frases_que_atan}\nNombres confusos: {Vigía de marcas.nombres_confusos}\nProblemas de redacción: {Editor.problemas}`,
  [field("aprobada", "boolean"), field("nota_de_1_a_10", "number"), field("cambios", "string", { list: true })]);
add("decidir", { kind: "if", name: "¿Se publica?", x: 1600, y: base.y, cond: { ref: "Juez.aprobada", op: "true", value: "" } });
add("si", { kind: "end", name: "Aprobada", x: 1920, y: base.y - 120, result: "Juez.cambios" });
agent("corrector", "Corrector", 1920, `Reescribe solo las frases con problemas, en español sencillo. Cambios pedidos: {Juez.cambios}\n\nPágina:\n${text}`,
  [field("frases_nuevas", "string", { list: true })], base.y + 120);

add("fin", { kind: "end", name: "Frases nuevas", x: 2240, y: base.y + 120, result: "Corrector.frases_nuevas" });
link("corrector", "fin");
link("start", "lector"); link("lector", "neutral"); link("neutral", "editor"); link("editor", "juez"); link("juez", "decidir");
link("decidir", "si", "yes"); link("decidir", "corrector", "no");

console.log("problems:", problems(flow));
await Bun.write(`${import.meta.dir}/flow.json`, JSON.stringify(flow, null, 2));
await Bun.write(`${import.meta.dir}/main.sb`, toSb(flow, { git: true }));
