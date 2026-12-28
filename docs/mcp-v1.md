# MCP y json-render (v1)

Superficie para agentes y página generada por el agente. Estado al 16-dic-2026:
en rama `feat/mcp-v1`, sin merge y sin producción.

## Qué hay

- **`POST /api/mcp`**: MCP sobre JSON-RPC 2.0 (protocolo 2025-06-18), Streamable
  HTTP sin sesión ni SSE. Autenticación con una API key de la cuenta
  (`Authorization: Bearer wfb_...`, las mismas de `/api/api-keys`). La empresa
  sale de la membresía del usuario, nunca del cuerpo; con más de una se elige
  con el header `X-empresa` (id o slug).
- **Diez herramientas**: `catalogo_componentes`, `datos_definir_campos`,
  `datos_guardar`, `datos_listar`, `datos_obtener`, `workflow_listar`,
  `workflow_ejecutar`, `workflow_historial`, `pagina_armar`, `pagina_leer`.
- **Cambio de nombre**: `pagina_publicar` pasó a llamarse `pagina_armar`
  (arma la página en el nodo); `pagina_publicar` queda para la publicación en
  `/f/<slug>`. Sin alias.
- **json-render**: catálogo cerrado de 11 componentes y 3 acciones
  (`lib/render/catalog.ts`), validador con errores por ruta
  (`lib/render/spec.ts`), plan resuelto (`lib/render/resolve.ts`), renderer
  React (`components/render/page-renderer.tsx`).
- **Publicación**: la página se guarda como texto JSON en la config del nodo
  Frontend (`renderSpec`) y de ahí se deriva la config que ya usan
  `/api/frontend/[id]/run|submit|action`. Sin endpoints nuevos de datos y sin
  migraciones. Sin página publicada, el panel genérico sigue igual.

## La página llama al workflow (alcance 16-dic, 16:00)

El backend es el workflow: la página no tiene lógica, sólo llama. En el
catálogo hay dos acciones para eso:

- `ejecutar_workflow`: botón que corre el workflow sin datos.
- `llamar_workflow`: el formulario manda sus valores (`campos` declarados en la
  página, sin pasar por Datos) y la página muestra lo que el workflow devuelve.

Camino completo: formulario → `POST /api/frontend/<id>/run` con `input` →
ruta de ejecución (que vuelve a validar los datos contra el disparador Manual)
→ motor → `GET /api/frontend/<id>/resultado?executionId=…` → la página muestra
la salida. La base la toca el workflow, nunca la página.

Una página que sólo llama no necesita colección: se publica igual, con una
advertencia, y `/api/datos` la sirve sin panel genérico.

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

## Historial de corridas (17-dic)

`workflow_historial` cierra el ciclo del agente: después de `workflow_ejecutar`
puede leer cómo terminó sin abrir la app. Devuelve poco por defecto, porque un
workflow con meses de corridas no puede volcar todo en una respuesta.

- Lista: las últimas corridas (10 por defecto, `limite` de 1 a 50), de la más
  nueva a la más vieja, con `total` (cuántas hay), `devueltas` y `limite`. Cada
  corrida trae estado, inicio, fin, duración, entrada, salida y error; los
  payloads de más de 2.000 caracteres se recortan con la marca `(recortado)`.
- Detalle: con `ejecucionId` devuelve esa corrida y sus pasos (nodo, tipo,
  estado, duración, error), hasta 50, con `totalPasos` aparte.
- Alcance: el workflow tiene que estar asignado a la empresa, igual que el
  resto de las herramientas; una ejecución de otro workflow se rechaza aunque
  el id exista.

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

## Paso de código adentro del workflow (opinión técnica, 16-dic)

Lo que hay hoy: **Fórmula (JSONata)** en `lib/steps/formula.ts`, aislado por
diseño (sin IO, sin red, sin funciones propias), con topes de 2.000 caracteres
de expresión, 256 KB de entrada y 1 s de evaluación. Cubre validar y
transformar datos con reglas propias. No hay paso de código arbitrario: el
motor ejecuta funciones TypeScript de la plataforma, y el código generado
(`/api/workflows/<id>/code`) es exportación, no ejecución de código del usuario.

Recomendación: usar Fórmula como el contrato de validación/transformación y
exponerla en el catálogo para que los agentes la usen. Si un caso real necesita
más (bucles, ramas, librerías), agregar un paso `Código` con una función JS en
`node:vm`: sin `require`, sin `fetch`, sin `process`, entrada y salida JSON,
1 s de tope, 256 KB. Costo: un paso y sus límites, sin infraestructura nueva.
Advertencia: `node:vm` no es una frontera de seguridad; sirve mientras el código
lo escriba la misma empresa dueña de la app (v1), no cuando convivan clientes
distintos. Antes de eso hay que moverlo a un sandbox real (Vercel Sandbox o
microVM aparte), que tiene costo por segundo y arranque en frío.

## Pendiente

- **CI**: la línea que agrega `tests/render` y `tests/mcp` a
  `.github/workflows/pr-checks.yml` quedó afuera porque el token de GitHub no
  tiene scope `workflow`. Los tests corren en local con
  `pnpm exec tsx --test tests/render/*.test.ts tests/mcp/*.test.ts`. Con un
  token con scope, la línea entra sola.
- Alcance de claves (lectura / escritura / ejecución) y claves por empresa.
- Página con datos en vivo sin polling de 5 s.
