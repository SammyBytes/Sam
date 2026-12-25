<!-- source: 989a4623c6f244f4 -->
# Identidad de GitHub App para Sam

De forma predeterminada, todo lo que Sam sube o abre usa la cuenta que tenga la
sesión iniciada en `gh` o configurada en `git`. Así, los commits automáticos
parecen hechos por una persona. Una GitHub App le da a Sam su propia identidad:

```text
sam[bot] <363373233+sam[bot]@users.noreply.github.com>
```

Los commits salen a nombre de `sam[bot]` y los pull requests muestran a
`sam[bot]` como autor. El número que va antes del usuario es el **id de usuario
del bot**, no el App ID; Sam lo consulta en `GET /users/<slug>[bot]`. La
aplicación nunca guarda un token de larga duración: Sam firma un JWT corto con
la clave privada de la app y lo cambia al ejecutar por un token de instalación
de una hora.

## 1. Crear la app

Puedes automatizar los pasos 1 a 3 con el flujo de manifiesto:

```bash
bun run create:github-app --repo SammyBytes/Sam --write-env
```

Abre GitHub en el navegador, crea la app con los permisos de abajo, escribe la
clave privada en `~/.config/sam/sam-app.pem`, guarda el entorno en
`~/.config/sam/github-app.env`, añade las variables que falten a `./.env` con
`--write-env` y abre la página de instalación. Usa `--no-open` para que solo
imprima las URL, `--org <login>` para crear la app en una organización y
`--help` para lo demás.

Si prefieres registrar la app a mano, estos son los pasos.

GitHub → **Settings → Developer settings → GitHub Apps → New GitHub App**.

- **Name**: `Sam`
- **Homepage URL**: `https://github.com/SammyBytes/Sam`
- **Webhook**: desmarca *Active*. Sam no recibe eventos.
- **Where can this app be installed?**: *Only on this account*.
- **Repository permissions**:
  - Contents: **Read and write** (subir ramas)
  - Pull requests: **Read and write** (abrir PR)
  - Issues: **Read** (reservado para lecturas de issues previstas; el runtime
    actual no llama a la API de issues)
  - Metadata: **Read** (automático)
- Deja el resto en *No access*.

Crea la app y anota el **App ID** que aparece en su página de ajustes.

## 2. Generar una clave privada

En la página de la app → **Private keys → Generate a private key**. GitHub
descarga un archivo `.pem` una sola vez. Guárdalo fuera del repositorio:

```bash
mkdir -p ~/.config/sam
mv ~/Downloads/sam.*.private-key.pem ~/.config/sam/sam-app.pem
chmod 600 ~/.config/sam/sam-app.pem
```

## 3. Instalar la app

Página de la app → **Install App** → `SammyBytes` → **Only select repositories**
→ `Sam`. Después de instalarla, la URL contiene el id de instalación:

```text
https://github.com/settings/installations/12345678
```

También puedes saltarte esto: Sam descubre la instalación a partir del
repositorio cuando `SAM_GITHUB_APP_INSTALLATION_ID` no está definida.

## 4. Configurar el entorno

Añade a `.env` (ignorado por git) o exporta en tu terminal:

```bash
SAM_GITHUB_APP_ID=123456
SAM_GITHUB_APP_PRIVATE_KEY_FILE=/home/sammy/.config/sam/sam-app.pem
SAM_GITHUB_APP_INSTALLATION_ID=12345678
```

| Variable | Obligatoria | Significado |
|---|---|---|
| `SAM_GITHUB_APP_ID` | sí | App ID de la página de ajustes de la app |
| `SAM_GITHUB_APP_PRIVATE_KEY_FILE` | una de las dos | Ruta al `.pem` |
| `SAM_GITHUB_APP_PRIVATE_KEY` | una de las dos | El PEM en línea; `\n` se expande |
| `SAM_GITHUB_APP_INSTALLATION_ID` | no | Se descubre desde el repositorio si falta |
| `SAM_GITHUB_APP_REPOSITORY` | no | `dueño/repositorio`; si falta, se lee de `origin` |

El nombre corto (slug) de la app se lee con `GET /app` en cada ejecución, así
que renombrar la app cambia el usuario del bot (`<slug>[bot]`) sin tocar el
entorno. No fijes el slug: un valor antiguo apunta a un bot que ya no existe.

Si no hay ninguna variable `SAM_GITHUB_APP_*`, `auth: auto` usa
`GH_TOKEN`/`GITHUB_TOKEN` cuando existe alguna; sin token, falla al llegar al
pull request con `PUBLISH_FAILED`. `auth: token` tiene el mismo requisito. Las
ejecuciones solo locales y `publish: commit | push` pueden seguir usando lo que
ya usen `gh` y `git`. `auth: app` exige credenciales de la app: sin variables
`SAM_GITHUB_APP_*`, la ejecución falla antes de que arranque el agente con
`CAPABILITY_ERROR`. Una app mal configurada o incompleta falla con
`GITHUB_APP_AUTH_FAILED`; no recurre a un token personal.

## 5. Qué inyecta Sam

Cuando una ejecución publica un pull request mediante un `forge` sin `auth`, con
`auth: app`, o con `auth: auto` mientras `SAM_GITHUB_APP_*` está configurada,
`resolveGithubAppEnv` crea un token y lo añade al entorno del proceso del agente
y a la publicación. Las ejecuciones locales, las que no usan `publish: pr` y los
forges con `auth: token` o `auth: none` nunca leen `SAM_GITHUB_APP_*`.

El token de instalación se guarda en memoria, según el id de la app, el id de
instalación y el repositorio. Se reutiliza hasta que le faltan cinco minutos
para caducar, así que varios agentes en un mismo proceso no crean un token por
llamada. No se escribe nada en disco. Estas peticiones a GitHub envían
`X-GitHub-Api-Version: 2026-03-10`.

El proceso hijo recibe:

```text
GH_TOKEN                        installation token (used by gh and gh's git helper)
GIT_AUTHOR_NAME                 sam[bot]
GIT_AUTHOR_EMAIL                <bot-user-id>+sam[bot]@users.noreply.github.com
GIT_COMMITTER_NAME              sam[bot]
GIT_COMMITTER_EMAIL             <bot-user-id>+sam[bot]@users.noreply.github.com
GIT_CONFIG_COUNT                one extra entry
GIT_CONFIG_KEY_n                http.https://github.com/.extraheader
GIT_CONFIG_VALUE_n              AUTHORIZATION: basic <base64 x-access-token:token>
```

El prefijo numérico es el id de usuario del bot (`GET /users/<slug>[bot]`),
**no** el App ID. Con el App ID la subida funciona, pero el commit queda sin
autor reconocido: GitHub muestra un avatar gris y `author.login` es `null`.

La entrada `extraheader` permite que un `git push` normal se autentique sin
escribir un gestor de credenciales y sin poner el token en la URL del remoto.
Todo queda limitado al proceso hijo; no se escribe nada en disco.

Si la app está configurada pero la autenticación falla, la ejecución falla con
`GITHUB_APP_AUTH_FAILED` en lugar de usar tu cuenta sin avisar.

## 6. Comprobar

```bash
# Mint a token and check the identity without printing the secret.
bun -e '
  const { resolveGithubAppEnv } = await import("./packages/runtime/src/engine/github/githubAppAuth.ts");
  const r = await resolveGithubAppEnv(process.env, { cwd: process.cwd() });
  if (!r.ok) { console.error(r.error.message); process.exit(1); }
  console.log(r.value ? Object.keys(r.value).sort().join("\n") : "no app configured");
'
```

Después ejecuta un flujo y revisa el resultado:

```bash
gh pr view <number> --json author --jq .author.login   # sam[bot]
git log -1 --format='%an <%ae>'                        # sam[bot] <...>
```

## 7. CI

GitHub Actions ya se autentica como `github-actions[bot]` con el
`GITHUB_TOKEN` del flujo, así que la app sirve sobre todo para ejecuciones
locales. Si un flujo necesita específicamente la identidad de Sam, crea el token
con
[`actions/create-github-app-token`](https://github.com/actions/create-github-app-token)
y expórtalo como `GH_TOKEN`.

## 8. Notas de seguridad

- El token de instalación caduca en una hora, se guarda en memoria mientras vive
  el proceso y está limitado a los permisos de la app y a los repositorios donde
  está instalada.
- El proceso hijo puede leer el token de su entorno. Da por hecho que cualquier
  agente que ejecutes puede usar los permisos de la app mientras dure la
  ejecución.
- Mantén la clave privada fuera del repositorio y de los registros de CI.
- Revoca la clave o desinstala la app si una ejecución se ve comprometida.
- La app no puede saltarse la protección de ramas: las ramas protegidas siguen
  rechazando las subidas según las reglas configuradas en el repositorio.
