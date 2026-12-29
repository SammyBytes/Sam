# Encargo: rediseñar la navegación superior de Sam Studio

Sam Studio es una app de escritorio donde una persona SIN perfil técnico dibuja flujos de agentes de IA en un lienzo y los ejecuta sobre una carpeta. El usuario dice: "la barra superior es incómoda; hay que mejorar la navegación, aprovechar el espacio y la experiencia".

## Cómo está hoy (ventana de 1280x800)
- Barra lateral izquierda de 270px: título "Sam Studio", botones "nuevo" y "plegar", "Inicio", buscador "Buscar (Ctrl K)", "Recientes" con proyectos (nombre + ruta).
- Fila 1 a la derecha: pestañas de los flujos del proyecto ("Revisar la tienda", "+").
- Fila 2: OTRA VEZ "Sam Studio" y OTRA VEZ "Revisar la tienda" (nombre editable), un gran hueco vacío, y botones sueltos todos iguales: deshacer, rehacer, "Ver todo", "Historial", "Conexiones", "⋯", "Ensayar" (principal, morado, no gasta dinero), "Ejecutar" (real, gasta dinero, apagado si falta algo).
- Problemas: marca y nombre repetidos, tres zonas separadas, acciones sin agrupar, no se ve qué es seguro y qué cuesta, el lienzo pierde alto.

## Todo esto debe seguir estando a un clic o dos
Cambiar de proyecto, cambiar de flujo, crear flujo, renombrar flujo, deshacer, rehacer, ver todo, historial, conexiones (con aviso si falta alguna clave), aviso "2 cosas por completar", Ensayar, Ejecutar, menú con: atajos, mover agentes, ordenar, guía, ver código, empezar de cero.

## Lo que entregas
Una maqueta ESTÁTICA y completa de la ventana: un solo documento HTML con todo el CSS dentro de <style>. Sin JavaScript, sin imágenes externas, sin fuentes externas (usa system-ui). Iconos en SVG inline sencillo o caracteres Unicode. Debe ocupar exactamente 1280x800 sin scroll (html y body con margin 0, width 1280px, height 800px, overflow hidden, box-sizing border-box en todo).
Muestra el lienzo con fondo punteado y este flujo dibujado: "Entrada" → "Revisor (Claude)" → "¿Aprobar?" → "Publicar informe". Muestra el aviso "2 cosas por completar". Textos en español.

Colores (tema oscuro): fondo #08090c, superficie #0d0f14, panel #12151c, hover #181c25, borde #2b313d, texto #e6e8ee, texto secundario #b0b8c6, terciario #8a93a3, acento linear-gradient(135deg,#7c5cff,#b06cff), aviso #f5b45a, ok #5fd3a0, cian #3ddcf0.

Cuida: nada se superpone ni se corta, contraste legible, objetivos de clic de 32px o más.

## Campos de la respuesta
- direction: tu idea en una frase.
- changes: de 3 a 5 cambios concretos y qué gana el usuario con cada uno.
- tradeoff: lo que se pierde o empeora con tu propuesta.
- html: el documento completo. Sé económico: menos de 250 líneas.
