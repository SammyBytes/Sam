# python3 -I apps/website/playground/pagina.py <width> <height>  →  prototype/index.html (English) and es.html
import json, pathlib, subprocess, sys
here = pathlib.Path(__file__).resolve().parent
out = here.parent / "prototype"
sys.path.insert(0, str(here))
from en import PAIRS
# node: name, what it does, left %, centre %
def case(lang, id, title, story, nodes, links, path, lines):
    return dict(id=id, title=title, story=story, nodes=nodes, links=links, path=path, lines=lines, code=(out / "casos" / lang / f"{id}.sb").read_text())
es = [
    case("es", "reclamo", "Responder un reclamo", "Llega la queja de un cliente. Una IA redacta la respuesta y otra la revisa antes de enviarla.",
         [["Reclamo", "Lo que dijo el cliente", 2, 50], ["Redacta", "Prepara la carta", 27, 50], ["Revisa", "¿Se puede enviar?", 52, 50], ["Lista para enviar", "La envías tú", 78, 24], ["Corregir", "La primera la mejora", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 4],
         ["Pegas el reclamo: «Mi pedido llegó incompleto».", "Una IA escribe una primera carta.", "Otra IA la lee: no dice cuándo llegará lo que falta.", "Vuelve a la primera para corregirlo. Al final la carta queda lista y la envías tú."]),
    case("es", "contrato", "Revisar un contrato", "Antes de firmar, una IA resume y otra busca lo peligroso.",
         [["Contrato", "El documento", 2, 50], ["Resume", "A qué te comprometes", 27, 50], ["Busca riesgos", "Cláusulas peligrosas", 52, 50], ["Tú decides", "Si ve un riesgo", 78, 24], ["Resumen", "Si no ve riesgos", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 3],
         ["Pegas el contrato de un proveedor.", "Una IA resume tus obligaciones.", "Otra IA encuentra una renovación automática.", "Te muestra la cláusula para que decidas. No reemplaza a tu abogado."]),
    case("es", "informe", "Informe de la semana", "Cada persona manda sus notas. El informe se arma solo.",
         [["Notas del equipo", "Una por persona", 2, 50], ["Selecciona", "Lo importante de cada nota", 27, 50], ["Redacta", "Junta todo", 52, 50], ["Informe", "Listo para leer", 78, 50]],
         [[0, 1], [1, 2], [2, 3]], [0, 1, 2, 3],
         ["Pegas las notas de doce personas.", "Se procesan de cinco en cinco, para no esperar una por una.", "Una IA une logros y problemas.", "Tienes el informe de la semana."]),
]
en = [
    case("en", "complaint", "Answer a complaint", "A customer complains. One AI writes the reply and another checks it before it goes out.",
         [["Complaint", "What the customer said", 2, 50], ["Write", "Drafts the letter", 27, 50], ["Check", "Can it be sent?", 52, 50], ["Ready to send", "You send it", 78, 24], ["Fix", "The first improves it", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 4],
         ["You paste the complaint: “My order arrived incomplete.”", "One AI writes a first letter.", "Another AI reads it: it never says when the rest will arrive.", "Back to the first one to fix it. The letter ends up ready, and you send it."]),
    case("en", "contract", "Review a contract", "Before you sign, one AI sums it up and another hunts for trouble.",
         [["Contract", "The document", 2, 50], ["Sum up", "What you commit to", 27, 50], ["Find risks", "Dangerous clauses", 52, 50], ["You decide", "If it sees a risk", 78, 24], ["Summary", "If it sees none", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 3],
         ["You paste a supplier’s contract.", "One AI sums up your obligations.", "Another AI finds an automatic renewal.", "It shows you the clause so you can decide. It does not replace your lawyer."]),
    case("en", "report", "Weekly report", "Everyone sends their notes. The report puts itself together.",
         [["Team notes", "One per person", 2, 50], ["Pick", "What matters in each", 27, 50], ["Write", "Puts it together", 52, 50], ["Report", "Ready to read", 78, 50]],
         [[0, 1], [1, 2], [2, 3]], [0, 1, 2, 3],
         ["You paste notes from twelve people.", "They are handled five at a time, not one by one.", "One AI combines wins and problems.", "You have the weekly report."]),
]
logos = subprocess.run(["bun", "-e", 'import {LOGOS} from "./apps/studio/src/core/logos"; console.log(JSON.stringify(LOGOS))'], cwd=here.parents[2], capture_output=True, text=True, check=True).stdout.strip()
spanish = (here / "pagina.html").read_text()
missing = [a for a, _ in PAIRS if a not in spanish]
assert not missing, f"no longer in pagina.html: {missing}"
english = spanish
for a, b in sorted(PAIRS, key=lambda p: -len(p[0])):
    english = english.replace(a, b)
for name, page, cases, other in [("index.html", english, en, ("es.html", "es", "ES")), ("es.html", spanish, es, ("index.html", "en", "EN"))]:
    for key, value in [("CASES_DATA", json.dumps(cases, ensure_ascii=False).replace("</", "<\\/")), ("LOGOS_DATA", logos), ("CRIT_W", sys.argv[1]), ("CRIT_H", sys.argv[2]), ("OTHER_HREF", other[0]), ("OTHER_LANG", other[1]), ("OTHER_LABEL", other[2])]:
        page = page.replace(key, value)
    (out / name).write_text(page)
