// The playground's examples. Each language has its own program, so names read naturally.
import type { Lang } from "../i18n";

/** name, what it does, column (% from the left), row (% from the top) */
type Card = [string, string, number, number];
export type Case = { title: string; story: string; nodes: Card[]; links: [number, number][]; path: number[]; lines: string[]; code: string };

const sources = import.meta.glob<string>("../cases/*/*.sb", { query: "?raw", import: "default", eager: true });
const code = (file: string) => {
  const found = sources[`../cases/${file}.sb`];
  if (!found) throw new Error(`no example ${file}.sb`);
  return found;
};

const fork = { links: [[0, 1], [1, 2], [2, 3], [2, 4]] as [number, number][] };
const line = { links: [[0, 1], [1, 2], [2, 3]] as [number, number][] };
const at = (names: [string, string][]): Card[] => names.map(([name, does], i) => [name, does, [2, 27, 52, 78, 78][i]!, names.length === 5 && i > 2 ? (i === 3 ? 24 : 76) : 50]);

export const cases: Record<Lang, Case[]> = {
  en: [
    { title: "Answer a complaint", story: "A customer complains. One AI writes the reply and another checks it before it goes out.", ...fork, path: [0, 1, 2, 4], code: code("en/complaint"),
      nodes: at([["Complaint", "What the customer said"], ["Write", "Drafts the letter"], ["Check", "Can it be sent?"], ["Ready to send", "You send it"], ["Fix", "The first improves it"]]),
      lines: ["You paste the complaint: “My order arrived incomplete.”", "One AI writes a first letter.", "Another AI reads it: it never says when the rest will arrive.", "Back to the first one to fix it. The letter ends up ready, and you send it."] },
    { title: "Review a contract", story: "Before you sign, one AI sums it up and another hunts for trouble.", ...fork, path: [0, 1, 2, 3], code: code("en/contract"),
      nodes: at([["Contract", "The document"], ["Sum up", "What you commit to"], ["Find risks", "Dangerous clauses"], ["You decide", "If it sees a risk"], ["Summary", "If it sees none"]]),
      lines: ["You paste a supplier’s contract.", "One AI sums up your obligations.", "Another AI finds an automatic renewal.", "It shows you the clause so you can decide. It does not replace your lawyer."] },
    { title: "Weekly report", story: "Everyone sends their notes. The report puts itself together.", ...line, path: [0, 1, 2, 3], code: code("en/report"),
      nodes: at([["Team notes", "One per person"], ["Pick", "What matters in each"], ["Write", "Puts it together"], ["Report", "Ready to read"]]),
      lines: ["You paste notes from twelve people.", "They are handled five at a time, not one by one.", "One AI combines wins and problems.", "You have the weekly report."] },
  ],
  es: [
    { title: "Responder un reclamo", story: "Llega la queja de un cliente. Una IA redacta la respuesta y otra la revisa antes de enviarla.", ...fork, path: [0, 1, 2, 4], code: code("es/reclamo"),
      nodes: at([["Reclamo", "Lo que dijo el cliente"], ["Redacta", "Prepara la carta"], ["Revisa", "¿Se puede enviar?"], ["Lista para enviar", "La envías tú"], ["Corregir", "La primera la mejora"]]),
      lines: ["Pegas el reclamo: «Mi pedido llegó incompleto».", "Una IA escribe una primera carta.", "Otra IA la lee: no dice cuándo llegará lo que falta.", "Vuelve a la primera para corregirlo. Al final la carta queda lista y la envías tú."] },
    { title: "Revisar un contrato", story: "Antes de firmar, una IA resume y otra busca lo peligroso.", ...fork, path: [0, 1, 2, 3], code: code("es/contrato"),
      nodes: at([["Contrato", "El documento"], ["Resume", "A qué te comprometes"], ["Busca riesgos", "Cláusulas peligrosas"], ["Tú decides", "Si ve un riesgo"], ["Resumen", "Si no ve riesgos"]]),
      lines: ["Pegas el contrato de un proveedor.", "Una IA resume tus obligaciones.", "Otra IA encuentra una renovación automática.", "Te muestra la cláusula para que decidas. No reemplaza a tu abogado."] },
    { title: "Informe de la semana", story: "Cada persona manda sus notas. El informe se arma solo.", ...line, path: [0, 1, 2, 3], code: code("es/informe"),
      nodes: at([["Notas del equipo", "Una por persona"], ["Selecciona", "Lo importante de cada nota"], ["Redacta", "Junta todo"], ["Informe", "Listo para leer"]]),
      lines: ["Pegas las notas de doce personas.", "Se procesan de cinco en cinco, para no esperar una por una.", "Una IA une logros y problemas.", "Tienes el informe de la semana."] },
  ],
};
