# Deuda de lint conocida

El repo nunca tuvo el lint en verde. El CI (`pr-checks.yml`) corre `ultracite
check` **solo sobre los archivos que toca cada PR**, así que la deuda no
bloquea mientras no se toquen esos archivos. Cuando un paso necesita tocar uno,
hay dos caminos: arreglar lo mecánico en el mismo PR (orden de imports, llaves
en `if`/`for` de una línea) o dejar el archivo eximido en `biome.jsonc` con un
comentario que diga por qué.

## Eximidos a propósito

- `lib/workflow-validator.ts` — no aplica; ver la lista real abajo.
- **`lib/flow-validator.ts`** (desde el paso "workflow vacío", 17-dic-2026).
  Validador de flujos que usa el armador por agente: 700 líneas densas. En ese
  paso solo se cambió la regla del workflow vacío (un flujo sin nodos es
  válido). Las llaves de una línea se arreglaron; quedan eximidas las reglas
  que piden reescribir el archivo:
  - `complexity/noExcessiveCognitiveComplexity` y
    `complexity/useSimplifiedLogicExpression`
  - `nursery/useMaxParams`
  - `performance/useTopLevelRegex` (13 regex dentro de funciones)
  - `style/useConsistentArrayType`
  - `suspicious/useIterableCallbackReturn`

  Limpiarlo es un paso propio, con las pruebas del armador como red: extraer
  las regex a constantes de módulo, partir `validateFlow` en funciones por
  familia de chequeo y bajar la cantidad de parámetros pasando un objeto de
  contexto.

## Eximidos en el paso "workflow vacío" (17-dic-2026)

Además de `lib/flow-validator.ts`, estos archivos se tocaron para el paso del
workflow vacío y arrastran deuda anterior. Lo mecánico (orden de imports,
llaves en `if`/`for` de una línea) se arregló; quedan eximidas solo las reglas
que pedirían reescribir funciones:

- `components/workflow/workflow-runs.tsx`: complejidad, ternario anidado,
  índice como key.
- `components/workflow/workflow-toolbar.tsx`: complejidad, `noAlert`,
  parámetros sin usar.
- `components/workflow/workflow-canvas.tsx`: `useExhaustiveDependencies` del
  efecto que ajusta la vista al cargar.
- `app/api/console/v1/workflows/[workflowId]/execute/route.ts`: complejidad de
  la ruta.

El plan para cada uno es el mismo: partir la función por familia de chequeo y
pasar un objeto de contexto en vez de muchos parámetros, con las pruebas del
pack (`tests/workflows`, `tests/console`) como red.
