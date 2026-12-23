menu = Menú
home = Inicio
new-project = Nuevo proyecto
open-folder = Abrir carpeta…
open-a-folder = Abrir una carpeta…
open-short = Abrir…
new-or-open = Nuevo proyecto o abrir
projects = Proyectos
all-projects = Todos los proyectos
pinned = Fijados
recent = Recientes
search = Buscar
search-shortcut = Buscar  (Ctrl K)
search-projects = Buscar proyectos
search-by = Buscar por nombre o carpeta
find-project = Encontrar un proyecto
view-all = Ver los { $count } proyectos
no-match = Ningún proyecto coincide con “{ $text }”.
expand = Desplegar menú
collapse = Plegar menú
keys = API keys
settings = Ajustes
help = Ayuda
missing-badge = { $count ->
        [one] falta { $count }
       *[other] faltan { $count }
    }
missing-title = { $count ->
        [one] falta { $count } clave
       *[other] faltan { $count } claves
    }
with-missing = { $label }, faltan claves: { $count }
open-project = Abrir { $name }
open-running = Abrir { $name }, en ejecución
running-title = { $path } · en ejecución
running = Ejecutando…
options = Opciones de { $name }
pin = Fijar arriba
unpin = Quitar de fijados
show-folder = Mostrar en la carpeta
remove-list = Quitar de la lista
cannot-show = Este prototipo no puede abrir { $path } en tu gestor de archivos.
your-projects = Tus proyectos
first-title = Crea tu primer proyecto
first-lead = Un proyecto es una carpeta con tu flujo de agentes de IA dentro.
examples = Empieza con un ejemplo
start-here = Empieza aquí
example-tour = Recorrido por cada nodo
example-tour-note = Agentes, comprobaciones, ramas y bucles. El ensayo no pide claves.
example-live = Una ejecución real
example-live-note = Dos modelos de Groq y Claude Code.
example-gate = Control antes de publicar
example-gate-note = Una cadena más larga de agentes y comprobaciones.
no-example = Este prototipo no abre “{ $name }”.
agents = { $count ->
        [one] { $count } agente
       *[other] { $count } agentes
    }
opened = Abierto { $when }
ago-now = ahora mismo
ago-minutes = hace { $count } min
ago-hours = hace { $count } h
ago-days = hace { $count } d
ago-months = { $count ->
        [one] hace { $count } mes
       *[other] hace { $count } meses
    }
flow-editor = Editor de flujos
keys-lead = Con una clave por proveedor basta; añade perfiles si necesitas más. Las claves se guardan en el llavero del sistema, nunca en los archivos del proyecto.
own-sign-in = Usa su propio inicio de sesión
ready = Listo
missing = Falta
default = Predeterminado
replace = Cambiar clave
remove = Quitar
replace-label = Cambiar la clave { $profile } de { $provider }
remove-label = Quitar la clave { $profile } de { $provider }
remove-ask = ¿Quitar la clave “{ $profile }” de { $provider } del llavero? Los agentes que la usen dejarán de funcionar.
remove-key = Quitar clave
keep = Conservar
add-profile = Añadir otro perfil
add-key = Añadir clave
profile-name = Nombre del perfil
provider-key = API key de { $provider }
save = Guardar
cancel = Cancelar
key-removed = Se quitó la clave “{ $profile }” de { $provider }.
key-exists = “{ $name }” ya existe. Usa “Cambiar clave” en ese perfil.
key-saved = Guardada. Este prototipo no conserva claves reales.
name = Nombre
location = Ubicación
choose-folder = Elegir carpeta…
chose-folder = Este prototipo no tiene selector de carpetas: eligió ~/Documents.
project-is = Un proyecto es una carpeta con tu flujo dentro.
will-rename = “{ $wanted }” ya existe. Se creará como “{ $name }”.
creates = Crea { $path }
create = Crear
name-empty = Ponle un nombre al proyecto.
name-long = Usa menos de 64 caracteres.
name-dot = El nombre no puede empezar con un punto.
name-chars = Usa solo letras, números, puntos, guiones y guiones bajos.
created = Se creó { $path }
created-as = “{ $wanted }” ya existía, así que se creó como “{ $name }”
opened-made-up = Este prototipo no tiene selector de carpetas: abrió una carpeta inventada.
removed = Se quitó { $name } de la lista. No se tocaron sus archivos.
undo = Deshacer
language = Idioma
language-note = Se aplica al menú al instante. El editor de flujos está en español por ahora.
no-help = La ayuda no forma parte de este prototipo.
first-run = Primer uso
layout = Formato del menú
layout-sidebar = Barra lateral
layout-rail = Riel y panel
layout-switcher = Selector arriba
first-run-see = Verlo
first-run-leave = Volver a los proyectos de ejemplo
first-run-note = Solo en este prototipo: la app como la ve alguien que aún no tiene proyectos.
