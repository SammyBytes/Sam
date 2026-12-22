import { For, createMemo } from "solid-js";
import { conditionText, pretty, says } from "../../core/data";
import { H, W, isLoop, outY, rect } from "../../core/geometry";
import { after } from "../../core/graph";
import { problems } from "../../core/rules";
import { place } from "../../state/motion";
import { run } from "../../state/rehearsal";
import { flow, selected } from "../../state/store";

export const boxOf = (id: string) => (flow().steps[id] ? rect(flow(), id, place) : { x: 0, y: 0, w: 0, h: 0 });

/** Where a wire leaves a step: a loop is left by the edge of its box. */
export function exit(id: string, out: string): { x: number; y: number } {
  const a = place(id);
  const kind = flow().steps[id]?.kind ?? "agent";
  if (isLoop(kind)) { const b = boxOf(id); return { x: b.x + b.w, y: a.y + H / 2 }; }
  return { x: a.x + W, y: a.y + outY(kind, out) };
}

export const entry = (id: string) => { const a = place(id); const b = flow().steps[id] && isLoop(flow().steps[id]!.kind) ? boxOf(id) : a; return { x: b.x, y: a.y + H / 2 }; };

export const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const bend = Math.max(36, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
};

export const feeding = createMemo(() => {
  const id = selected();
  return new Set(id && flow().steps[id] ? Object.keys(flow().steps).filter((other) => other !== id && after(flow(), other).has(id)) : []);
});

export const missing = createMemo(() => new Map(problems(flow()).map((p) => [p.id, p.short])));

/** After a rehearsal, what it never reached fades. */
export const skipped = (id: string) => run().done && id !== "start" && !run().entries.some((e) => e.id === id);

const TOKEN = /(\{[^{}]+\.[^{}]+\})/;

export function summary(id: string): string {
  const s = flow().steps[id]!;
  if (s.kind === "agent") return s.prompt.replace(/\s+/g, " ").trim() || "¿Qué tiene que hacer?";
  if (s.kind === "check") return s.command || "¿Qué comando?";
  if (s.kind === "if") return conditionText(s);
  if (s.kind === "end") return s.result ? `Entrega {${s.result}}` : "Entrega lo último que se respondió";
  return `Ejemplo: «${run().input}»`;
}

/** Text with its data as pills. */
export function Words(props: { text: string }) {
  return <For each={props.text.split(TOKEN).filter(Boolean)}>{(part) => (TOKEN.test(part) ? <span class="token">{pretty(part.slice(1, -1))}</span> : part)}</For>;
}

/** What a loop does, as a sentence. */
export function rule(id: string): string {
  const s = flow().steps[id];
  if (!s) return "";
  if (s.kind === "repeat") return s.cond.ref ? `hasta que ${says(s.cond.ref)} · máx. ${s.rounds}` : `máximo ${s.rounds} veces`;
  return s.list ? `una vez por cada ${s.item}` : "elige de qué lista";
}

export const answered = (id: string) => {
  const mine = run().entries.filter((e) => e.id === id).at(-1);
  if (!mine) return undefined;
  if (mine.state === "running") return { state: mine.state, note: mine.note, badge: mine.kind === "if" ? "Decidiendo…" : "Trabajando…", good: true };
  const approved = mine.answer.find((a) => a.label === "aprobado");
  const no = mine.answer.find((a) => a.value === "no" || a.value === "falló");
  const list = mine.answer.find((a) => a.value.startsWith("• "));
  const count = list ? ` · ${list.value.split("\n").length} ${list.label}` : "";
  const badge = mine.kind === "if" ? `Fue por «${mine.answer[0]?.value}»` : approved ? (approved.value === "sí" ? "Aprobado" : `No aprobado${count}`) : no ? `${no.label}: ${no.value}${count}` : mine.turn ? `Listo · ${mine.turn.toLowerCase()}` : "Listo";
  return { state: mine.state, note: mine.note, badge, good: !no };
};
