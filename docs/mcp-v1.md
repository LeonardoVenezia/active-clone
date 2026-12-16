# MCP y json-render (v1)

Superficie para agentes y página generada por el agente. Estado al 16-dic-2026:
en rama `feat/mcp-v1`, sin merge y sin producción.

## Qué hay

- **`POST /api/mcp`**: MCP sobre JSON-RPC 2.0 (protocolo 2025-06-18), Streamable
  HTTP sin sesión ni SSE. Autenticación con una API key de la cuenta
  (`Authorization: Bearer wfb_...`, las mismas de `/api/api-keys`). La empresa
  sale de la membresía del usuario, nunca del cuerpo; con más de una se elige
  con el header `X-empresa` (id o slug).
- **Nueve herramientas**: `catalogo_componentes`, `datos_definir_campos`,
  `datos_guardar`, `datos_listar`, `datos_obtener`, `workflow_listar`,
  `workflow_ejecutar`, `pagina_publicar`, `pagina_leer`.
- **json-render**: catálogo cerrado de 11 componentes y 3 acciones
  (`lib/render/catalog.ts`), validador con errores por ruta
  (`lib/render/spec.ts`), plan resuelto (`lib/render/resolve.ts`), renderer
  React (`components/render/page-renderer.tsx`).
- **Publicación**: la página se guarda como texto JSON en la config del nodo
  Frontend (`renderSpec`) y de ahí se deriva la config que ya usan
  `/api/frontend/[id]/run|submit|action`. Sin endpoints nuevos de datos y sin
  migraciones. Sin página publicada, el panel genérico sigue igual.

## Alcance y límites de la v1

- Un workflow entra en el alcance MCP sólo si está asignado a la empresa
  (`management_workflow_scopes`), la misma regla que usa el panel.
- `workflow_ejecutar` tiene la misma autoridad que el botón Ejecutar de la app:
  no hay alcance de clave de sólo lectura. Si un flujo mueve dinero, un agente
  con la clave puede dispararlo. Separar alcances por clave es lo primero que
  hay que hacer si eso molesta.
- Las herramientas de datos respetan `DATOS_STORAGE_ENABLED`. Los previews
  comparten la base con producción, así que no se prendió en ningún entorno.
- Nombres y descripciones de las herramientas en español, igual que el resto
  del vocabulario del producto. Pasarlas a inglés es cosmético.
- Sin `GET` (no hay stream) ni sesiones: cada POST es independiente.

## Ejecución: qué se compartió y qué no

`lib/workflows/start-run.ts` tiene la cola común: reglas del disparador Manual
(`prepareManualRun`), detección de pasos de Datos (`needsDatosContext`),
registro de la ejecución y disparo del motor (`startWorkflowRun`). La ruta
`/api/workflow/[id]/execute` y la herramienta `workflow_ejecutar` la usan las
dos.

Lo que **no** se comparte es la autorización, porque son decisiones distintas:
la ruta decide con la sesión (dueño o compartido), MCP decide con la empresa a
la que está asignado el workflow. Antes de llamar a la cola común, cada una
resuelve sus datos (organización, rol, alcance de variables de empresa).

Riesgo concreto de este cambio: se tocó la ruta de ejecución que hoy corre en
producción. Lo que se movió fue el tramo posterior a las autorizaciones
(validación del disparador Manual, insert de la ejecución, `start()`), sin
cambiar sus decisiones ni sus respuestas: los errores del disparador conservan
`missingInput`, `tooLongInput` e `invalidInputFields`. La ruta sigue sin tests
automáticos (su cobertura es manual), así que conviene un Ejecutar real en
preview antes de mergear.

## Pendiente

- **CI**: la línea que agrega `tests/render` y `tests/mcp` a
  `.github/workflows/pr-checks.yml` quedó afuera porque el token de GitHub no
  tiene scope `workflow`. Los tests corren en local con
  `pnpm exec tsx --test tests/render/*.test.ts tests/mcp/*.test.ts`. Con un
  token con scope, la línea entra sola.
- `workflow_historial` (leer ejecuciones y logs desde MCP) para cerrar el ciclo
  del agente sin abrir la app.
- Alcance de claves (lectura / escritura / ejecución) y claves por empresa.
- Página con datos en vivo sin polling de 5 s.
