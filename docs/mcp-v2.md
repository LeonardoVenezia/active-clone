# MCP v2: el agente arma el proyecto

Estado al 24-dic-2026, rama `feat/mcp-agente`. Sobre la v1 (`docs/mcp-v1.md`), que ya está en main.

## Qué cambia

- **El agente puede crear y editar workflows.** `workflow_crear`, `workflow_editar` y `workflow_obtener`, con el mismo validador del builder (`lib/flow-validator.ts`) antes de guardar. Todo queda como borrador: no activa nada.
- **El agente puede borrar lo que creó.** `workflow_borrar` con su propio alcance (`workflows:borrar`, apagado por defecto). Sólo borra borradores o workflows pausados: uno activo se pausa primero y el error dice dónde. Si el workflow tiene corridas guardadas, la primera llamada dice cuántas y pide `confirmar: true`; el borrado se lleva el workflow, sus corridas y sus logs.
- **Datos completo.** Se suma `datos_borrar`. Ya estaban definir campos, guardar, listar y obtener.
- **Regla de plata.** `workflow_ejecutar` clasifica los pasos (`lib/mcp/guards.ts`): un workflow con un paso de pago no se ejecuta nunca desde una clave; uno con un paso contra un servicio externo tampoco, por ahora. El agente lo arma y la corrida la dispara una persona.
- **Errores que enseñan** (`lib/mcp/errors.ts`). Cada error dice qué necesitaba, qué opción lo habilita, quién puede cambiarla y en qué pantalla está. Vienen en texto y en campos (`comoSeguir`, `quienPuede`, `donde`).

## Las herramientas

| Herramienta | Qué hace |
| --- | --- |
| `catalogo_componentes` | Catálogo cerrado de la página json-render |
| `datos_definir_campos` | Campos tipados de una colección |
| `datos_guardar` | Crea o reemplaza un registro |
| `datos_listar` | Lista registros (máx. 200) |
| `datos_obtener` | Lee un registro |
| `datos_borrar` | Borra un registro |
| `workflow_listar` | Workflows del proyecto con su id |
| `workflow_obtener` | Nodos, conexiones, resumen y si un agente puede correrlo |
| `workflow_crear` | Crea y guarda como borrador |
| `workflow_editar` | Reemplaza nodos y conexiones, validados |
| `workflow_borrar` | Borra un borrador o un pausado; con corridas, pide confirmar |
| `workflow_ejecutar` | Corre, si no hay pasos de plata ni de integración |
| `workflow_historial` | Últimas corridas y detalle de una |
| `pagina_publicar` | Publica la página en el nodo Frontend |
| `pagina_leer` | Lee la página publicada y su resumen |

## Por qué el filtro de pasos es una lista blanca

Un actionType nuevo (un plugin, un paso de solución) no se puede clasificar solo. Con lista blanca, lo que no está permitido explícitamente queda del lado seguro: el agente lo arma, la persona lo corre. La lista de pasos seguros está en `lib/mcp/guards.ts`: Datos, Fórmula, Condition, Delay, Approval, Loop, Unir y Frontend.

## Pendiente

- Alcances: ya están en la rama `feat/mcp-claves` (`workflows:leer`, `workflows:escribir`, `workflows:borrar`, `corridas:ejecutar`, `datos:leer`, `datos:escribir`, `pagina:borrador`), con vencimiento y pantalla. Lo que falta es que la clave sea **de un proyecto** y no de la cuenta: eso va con la migración 0017, en la rama `feat/proyectos-accesos`.
- Habilitar integraciones por workflow desde la configuración del proyecto, si el dueño lo decide.
- Modelo visible usuario + proyecto + invitaciones sobre la empresa de Better Auth.
- `tests/mcp` en CI: la línea de `pr-checks.yml` sigue afuera porque el token no tiene scope `workflow`.
