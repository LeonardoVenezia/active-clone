# MCP v2: el agente arma el proyecto

Estado al 24-dic-2026, rama `feat/mcp-agente`. Sobre la v1 (`docs/mcp-v1.md`), que ya está en main.

## Qué cambia

- **El agente puede crear y editar workflows.** `workflow_crear`, `workflow_editar` y `workflow_obtener`, con el mismo validador del builder (`lib/flow-validator.ts`) antes de guardar. Todo queda como borrador: no activa nada.
- **El agente puede borrar lo que creó.** `workflow_borrar` con su propio alcance (`workflows:borrar`, apagado por defecto). Sólo borra borradores o workflows pausados: uno activo se pausa primero y el error dice dónde. Si el workflow tiene corridas guardadas, la primera llamada dice cuántas y pide `confirmar: true`; el borrado se lleva el workflow, sus corridas y sus logs.
- **Los pasos se validan en el servidor.** `workflow_crear` y `workflow_editar` corren `lib/mcp/steps.ts` antes de guardar: un actionType que no existe o una operación de Datos que no existe se rechazan con el nodo y la lista de lo que sí hay (para restar se usa `add` con `amount` negativo). Lo que no se puede validar desde el servidor (una integración, una expresión de Fórmula) se guarda como **advertencia** y la respuesta no dice que esté listo. El editor web sigue validando en el cliente; esto es la misma regla del lado del servidor.
- **El piso del stock se respeta.** `add` acepta `amount` y `min` como número o como texto (`"0"`, `"-{{@t:...}}"`): se parsean a número antes de operar y el mínimo se compara numéricamente. Si el resultado queda por debajo del mínimo, no se aplica y el motivo lo dice. Probado en `datosAdd` y en `applyTogether`.
- **Una sola sintaxis de referencia.** El motor resuelve `{{@idDelPaso:EtiquetaDelPaso.campo}}` (`processTemplates` en `lib/workflow-executor.workflow.ts`). La forma vieja `{{Etiqueta.campo}}`, que quedó en los placeholders de algunos plugins, **no** se resuelve: llega literal al texto. Los catálogos documentan la forma con arroba y no repiten la otra.
- **Integraciones validadas.** Con el catálogo en mano, `workflow_editar` revisa los parámetros obligatorios de una acción (`resend/send-email` sin `emailTo` se rechaza) y rechaza una acción que no existe, salvo `confirmar: true`.
- **`operations` se guarda como texto JSON.** Es la forma que el motor resuelve: `processTemplates` sólo reemplaza referencias dentro de valores de texto. Si llega como lista, se serializa al guardar, así lo releído es siempre igual.
- **Ida y vuelta.** `workflow_obtener` devuelve `operations` como el texto JSON que guarda el editor; `workflow_editar` acepta lista o texto JSON, así que leer y volver a guardar no rompe.
- **Catálogo de pasos.** `pasos_catalogo` devuelve cada actionType con sus operaciones, los parámetros de cada una con su tipo, qué devuelve y si un agente puede correrlo. Es la misma tabla que usa la validación: no hay dos verdades.
- **Datos completo.** Se suma `datos_borrar`, `datos_colecciones`, y `datos_listar` distingue una colección que no existe de una vacía. Ya estaban definir campos, guardar, listar y obtener.
- **Regla de plata.** `workflow_ejecutar` clasifica los pasos (`lib/mcp/guards.ts`): un workflow con un paso de pago no se ejecuta nunca desde una clave; uno con un paso contra un servicio externo tampoco, por ahora. El agente lo arma y la corrida la dispara una persona.
- **Errores que enseñan** (`lib/mcp/errors.ts`). Cada error dice qué necesitaba, qué opción lo habilita, quién puede cambiarla y en qué pantalla está. Vienen en texto y en campos (`comoSeguir`, `quienPuede`, `donde`).

- **Los pasos del proyecto tienen contrato.** `lib/steps/contrato.ts` es la única tabla: qué recibe y qué devuelve cada paso propio del proyecto (Conciliar Pagos, Comparar Stock, Revisar Envíos, Alertas de Stock, Preparar Avisos, Preparar Respuestas). El catálogo (`pasos_catalogo`) publica esos campos con su tipo y los anidados (`resumen.conciliados`, `resumen.diferente`), y el validador rechaza una referencia a un campo que el paso no devuelve, con la lista de los que sí. Antes el agente adivinaba el campo, la condición quedaba siempre falsa y nadie se enteraba hasta correrlo. Los pasos que son listas (`vista`, `filas`, `advertencias`, `omitidos`) se rechazan si se escriben como valor único. Las entradas obligatorias (`ventas` y `pagos` en Conciliar Pagos, `mlItems` y `tnProducts` en Comparar Stock) se exigen al guardar: sin ellas el paso falla al correr.

- **Un solo nombre por cosa, y el viejo como alias.** La herramienta y el paso Datos dicen lo mismo con dos nombres: `datos_listar` devuelve `registros` (clave/valor) y `records` (key/value, el nombre del motor), `datos_guardar` y `datos_obtener` devuelven `valor` y `record.value`. Así una referencia copiada de la herramienta sirve tal cual en el workflow, sin traducirla. Se corrigió además `datos_colecciones`, que usaba `registros` para el total: ahora es `cantidad`, porque `registros` es la lista.

## Las herramientas

| Herramienta | Qué hace |
| --- | --- |
| `catalogo_componentes` | Catálogo cerrado de la página json-render, completo en el texto |
| `pasos_catalogo` | Pasos, operaciones, parámetros y qué devuelve cada uno |
| `integraciones_catalogo` | Integraciones, sus acciones, parámetros y qué devuelve cada una |
| `datos_definir_campos` | Campos tipados de una colección |
| `datos_guardar` | Crea o reemplaza un registro |
| `datos_listar` | Lista registros (máx. 200); dice si la colección no existe |
| `datos_colecciones` | Colecciones del proyecto, con registros y campos |
| `datos_obtener` | Lee un registro |
| `datos_borrar` | Borra un registro |
| `workflow_listar` | Workflows del proyecto con su id |
| `workflow_obtener` | Nodos, conexiones, resumen y si un agente puede correrlo |
| `workflow_crear` | Crea y guarda como borrador |
| `workflow_editar` | Reemplaza nodos y conexiones, validados; avisa si se lleva la página publicada |
| `workflow_borrar` | Borra un borrador o un pausado; con corridas, pide confirmar |
| `workflow_ejecutar` | Corre, si no hay pasos de plata ni de integración |
| `workflow_historial` | Últimas corridas y detalle de una |
| `pagina_armar` | Arma la página y la guarda en el nodo Frontend |
| `pagina_publicar` | Publica la página en `/f/<slug>` y cambia el acceso |
| `pagina_leer` | Lee la página armada y su resumen |

> **Cambio de nombre.** Esta herramienta se llamaba `pagina_publicar` y no publicaba nada en una URL: guardaba la página en el nodo. Ahora se llama `pagina_armar`, y `pagina_publicar` queda para la publicación real en `/f/<slug>`. Si un cliente tenía la lista de herramientas fijada, tiene que actualizarla: no hay alias.

## Por qué el filtro de pasos es una lista blanca

Un actionType nuevo (un plugin, un paso de solución) no se puede clasificar solo. Con lista blanca, lo que no está permitido explícitamente queda del lado seguro: el agente lo arma, la persona lo corre. La lista de pasos seguros está en `lib/mcp/guards.ts`: Datos, Fórmula, Condition, Delay, Approval, Loop, Unir y Frontend.

## Pendiente

- Alcances: ya están en la rama `feat/mcp-claves` (`workflows:leer`, `workflows:escribir`, `workflows:borrar`, `corridas:ejecutar`, `datos:leer`, `datos:escribir`, `pagina:borrador`), con vencimiento y pantalla. Lo que falta es que la clave sea **de un proyecto** y no de la cuenta: eso va con la migración 0017, en la rama `feat/proyectos-accesos`.
- Habilitar integraciones por workflow desde la configuración del proyecto, si el dueño lo decide.
- Modelo visible usuario + proyecto + invitaciones sobre la empresa de Better Auth.
- `tests/mcp` en CI: la línea de `pr-checks.yml` sigue afuera porque el token no tiene scope `workflow`.
