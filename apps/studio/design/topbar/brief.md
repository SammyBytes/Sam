# Encargo: la navegación del editor de Sam Studio

Sam Studio es una app de escritorio para adultos que trabajan horas dibujando flujos de agentes de IA. Referencias: el editor de n8n, Linear, tldraw. Se quiere calma: suave, cómodo a la vista, minimalista, pulido y útil. Nada infantil.

## Problema actual
Tres franjas apiladas, "Sam Studio" y el nombre del flujo repetidos, una fila de botones con borde todos iguales.

## Qué está ya hecho (NO lo escribas)
Un riel lateral de 52px (proyectos, inicio, buscar, ayuda), el lienzo punteado con los cuatro nodos (entre y=352 y y=490) y este sistema visual:
- Variables: --bg --surface --raised --hover --line --line-strong --text --muted --faint --accent --accent-ink --warn --warn-soft --ok --radius --shadow
- Clases: .btn (fantasma), .btn.outline, .btn.primary, .btn.disabled, .btn.icon (32x32), .btn.on, .group (fila), .panel (contenedor flotante), .divider, .spacer, .crumb (texto tenue), .title, .chip (aviso ámbar, con <span class="dot"></span>), .hint
- Iconos: <svg class="i"><use href="#i-NOMBRE"/></svg> con NOMBRE = home folder search undo redo fit plus minus history plug more flask play chevron alert check help bot input user file

## Qué entregas
- chrome: SOLO el HTML de la navegación (barras, paneles, pestañas), que se pega sobre el lienzo.
- css: solo la posición y disposición de tus contenedores. Usa position: fixed. La ventana mide 1280x800 y tu zona empieza en left: 52px. Ocupa solo y<300 y y>540, para no tapar los nodos.
- direction: tu idea en una frase. changes: 3 cambios y lo que gana el usuario.

## Reglas
- Debe estar: proyecto y flujo actual (una sola vez), crear flujo, deshacer, rehacer, ver todo, zoom, historial, conexiones (falta 1 clave), "2 cosas por completar", Ensayar (icono flask, gratis), Ejecutar (icono play, gasta dinero, desactivado), menú "más" (icono more). Todo como control visible o icono; no dibujes menús abiertos.
- Ensayar es la única acción con color de acento. El ámbar solo para lo que falta.
- Prohibido: emojis, caracteres como ▶ ⚠ ↶, degradados, sombras de color, colores propios, más de una fila de botones arriba, bordes en cada botón, mayúsculas sostenidas, textos largos.
- Usa los iconos con texto corto solo donde ayude. Mucho aire. Nada se corta ni se superpone. Un contenedor con varios elementos necesita display:flex; align-items:center; gap:4px.
