# @sam-lang/spec

Contratos puros que comparten el compilador y el runtime. Define qué runners,
protocolos y modos de permiso existen, sin leer ficheros, entorno ni red.

## Uso

```ts
import { AgentRunner, type AgentRunnerKind } from "@sam-lang/spec";

const kind: AgentRunnerKind = AgentRunner.OPENCODE;
```

## API

- `AgentRunner` / `AgentRunnerKind` — estrategias de ejecución local.
- `ProviderProtocol` / `ProviderProtocolKind` — protocolos HTTP.
- `CLAUDE_PERMISSION_MODES` / `ClaudePermissionMode` — modos de Claude Code.
- `IsolateAgentRunner` / `IsolateAgentRunnerKind` — aislamiento de workspace.
- `CapabilityKind`, `VcsProvider`, `VcsMode`, `VcsPublish`, `ForgeProvider`,
  `ForgeAuth`, `SandboxProvider` — kinds y providers de capabilities. El
  lenguaje nombra el kind (`vcs`); el backend (`git`) es un provider.

## Qué garantiza

- No importa `node:*`, `Bun.*` ni ningún otro paquete del workspace.
- No tiene efectos ni estado mutable.

## Qué no hace

- No ejecuta nada ni valida configuración de usuario. Eso vive en `compiler`.

## Dependencias y errores

- Sin dependencias. No emite errores.

## Compatibilidad

- Quitar o renombrar una constante es breaking para el compilador, el runtime y
  los programas `.sb` que la usan.
