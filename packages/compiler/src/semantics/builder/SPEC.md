# Semantic model builder

`buildSemanticModel(program)` never throws; what it cannot resolve stays `unknown`.

| File | Holds |
| --- | --- |
| `index.ts` | Declarations first, then each flow |
| `declarations.ts` | Symbols and their members |
| `walk.ts` | Scopes and references in flow bodies |
| `types.ts` | Annotated and inferred types |
| `references.ts` | Reference records |
