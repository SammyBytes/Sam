# python3 -I apps/website/playground/pagina.py <screenshot width> <height>  →  prototype/index.html
import json, pathlib, sys
here = pathlib.Path(__file__).resolve().parent
out = here.parent / "prototype"
# node: name, what it does, left %, centre %
def case(id, title, story, nodes, links, path, lines):
    return dict(id=id, title=title, story=story, nodes=nodes, links=links, path=path, lines=lines, code=(out / "casos" / f"{id}.sb").read_text())
cases = [
    case("reclamo", "Responder un reclamo", "Llega la queja de un cliente. Una IA redacta la respuesta y otra la revisa antes de enviarla.",
         [["Reclamo", "Lo que dijo el cliente", 2, 50], ["Redacta", "Prepara la carta", 27, 50], ["Revisa", "¿Se puede enviar?", 52, 50], ["Lista para enviar", "La envías tú", 78, 24], ["Corregir", "La primera la mejora", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 4],
         ["Pegas el reclamo: «Mi pedido llegó incompleto».", "Una IA escribe una primera carta.", "Otra IA la lee: no dice cuándo llegará lo que falta.", "Vuelve a la primera para corregirlo. Al final la carta queda lista y la envías tú."]),
    case("contrato", "Revisar un contrato", "Antes de firmar, una IA resume y otra busca lo peligroso.",
         [["Contrato", "El documento", 2, 50], ["Resume", "A qué te comprometes", 27, 50], ["Busca riesgos", "Cláusulas peligrosas", 52, 50], ["Tú decides", "Si ve un riesgo", 78, 24], ["Resumen", "Si no ve riesgos", 78, 76]],
         [[0, 1], [1, 2], [2, 3], [2, 4]], [0, 1, 2, 3],
         ["Pegas el contrato de un proveedor.", "Una IA resume tus obligaciones.", "Otra IA encuentra una renovación automática.", "Te muestra la cláusula para que decidas. No reemplaza a tu abogado."]),
    case("informe", "Informe de la semana", "Cada persona manda sus notas. El informe se arma solo.",
         [["Notas del equipo", "Una por persona", 2, 50], ["Selecciona", "Lo importante de cada nota", 27, 50], ["Redacta", "Junta todo", 52, 50], ["Informe", "Listo para leer", 78, 50]],
         [[0, 1], [1, 2], [2, 3]], [0, 1, 2, 3],
         ["Pegas las notas de doce personas.", "Se procesan de cinco en cinco, para no esperar una por una.", "Una IA une logros y problemas.", "Tienes el informe de la semana."]),
]
page = (here / "pagina.html").read_text()
page = page.replace("CASES_DATA", json.dumps(cases, ensure_ascii=False).replace("</", "<\\/"))
import subprocess
logos = subprocess.run(["bun", "-e", 'import {LOGOS} from "./apps/studio/src/core/logos"; console.log(JSON.stringify(LOGOS))'], cwd=here.parents[2], capture_output=True, text=True, check=True).stdout
page = page.replace("LOGOS_DATA", logos.strip())
page = page.replace("CRIT_W", sys.argv[1]).replace("CRIT_H", sys.argv[2])
(out / "index.html").write_text(page)
