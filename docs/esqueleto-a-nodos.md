# El esqueleto escrito por el código

> **En pausa (26/12).** Este diseño no se puede implementar con el lienzo actual: las Conditions tienen una sola salida y el cuerpo de un Loop son 1 a 3 pasos adentro del nodo, sin Loops anidados. El mapeo de la sección 1 asume dos cosas que el producto no tiene todavía. Se retoma cuando se amplíen el Loop y la Condition. Ver el aviso en `esqueleto-primero.md`.

Hoy el esqueleto se acepta y se le pasa al modelo en el prompt, y el modelo igual arma su patrón de siempre: la Fórmula que parte la lista en baldes y un Loop por balde (3 de 3 en la última medición). La forma acordada no sobrevive al llenado.

Este paso cambia eso: el esqueleto aceptado se escribe como nodos y conexiones desde el código, y el modelo sólo llena configuración. La forma deja de depender de que el modelo la respete.

## 1. Cómo se traduce cada bloque a nodos

| Bloque | Nodo que escribe el código | Conexiones |
|---|---|---|
| `step` con app nativa (slack, tiendanube, mercadopago…) | Nodo de acción del plugin de esa app, con la etiqueta de `does`. La acción exacta la elige el modelo al llenar | Entra desde el paso anterior; sale al siguiente |
| `step` con app de Composio (gmail, googlesheets, googledrive, notion…) | Nodo `composio/run-tool` con el toolkit de la app y la etiqueta de `does` | Igual |
| `step` con `formula` | Nodo Formula vacío (sin expresión) | Igual |
| `loop` | Nodo Loop con la lista vacía | Entra desde el paso anterior; los bloques de adentro cuelgan de su salida; el último paso de adentro vuelve al Loop |
| `branch` | Nodo Condition vacío (sin expresión), con sus dos salidas | Entra desde el paso anterior; la salida "sí" al primer bloque de `then`; la salida "no" al primer bloque de `else`, o al siguiente bloque del mismo nivel si no hay `else` |
| `stop` | No es un nodo | La rama termina ahí: esa salida no se conecta al resto del Loop |

Un Loop anidado es un Loop conectado adentro del Loop de afuera, exactamente como dice el esqueleto. La Fórmula de partición no se escribe nunca: si el esqueleto no la declara, no existe.

## 2. Qué decide el código y qué el modelo

**El código (forma, nunca lógica):**
- Cuántos nodos hay y de qué clase.
- Qué está adentro de qué (Loop dentro de Loop, ramas adentro del Loop del elemento).
- El orden y todas las conexiones, incluidas las dos salidas de cada Condition.
- La etiqueta visible de cada nodo, tomada del `does` del esqueleto.
- Nada más: ninguna fórmula, ningún parámetro, ningún umbral, ningún texto de negocio, ninguna lista, ninguna acción concreta.

**El modelo (contenido):**
- La acción real de cada paso (slug del catálogo vivo) y sus parámetros.
- La expresión de cada Condition y la fórmula de cada Formula.
- Sobre qué lista itera cada Loop.
- Los valores que el pedido fija: canal, planilla, umbral, formato de número.
- Los prompts de IA de cada paso.

Si para escribir la forma hace falta inventar lógica (una condición que el esqueleto no declaró, un cálculo que nadie pidió), el código no la escribe: avisa y frena.

## 3. Cuando la forma aprobada no se puede mapear

- **Rama sin `else` y el flujo sigue después:** el "no" va al siguiente bloque del mismo nivel; si el nivel termina ahí, se cierra. Es una convención fija, no una decisión de negocio.
- **Condition sin dato para comparar:** se escribe el nodo vacío y el modelo la llena; si no hay dato, aparece el error que ya existe hoy ("dato usado antes de existir") y el trabajo cierra parcial con el motivo.
- **Loop sin lista:** se escribe el Loop y el modelo pone la lista; si no la pone, lo marca el validador de hoy.
- **Un dato del pedido que ningún bloque produce** (por ejemplo "si el monto supera 50.000 marcá prioritaria" y el esqueleto no tiene un bloque para eso): no se escribe nada. Se avisa en palabras al usuario y se le pide aprobar la forma otra vez, con el faltante dicho.
- **Cualquier caso que necesite lógica:** fallback y aviso. Nunca a medias, nunca inventando.

## 4. Cómo se mide

Se corren tres veces el pedido de reclamos y tres el simple, en serie, y se reportan los mismos cuatro números que hoy:

1. Esqueletos aceptados a la primera.
2. Esqueletos aceptados después de una vuelta.
3. Lienzos mal con esqueleto aceptado.
4. Veces que intervino el colapso.

Más dos nuevos, que son los que dicen si esto sirve:

5. **Cuántas veces el llenado respetó la forma escrita:** el código compara los nodos y conexiones que escribió con lo que quedó al final. Si el modelo agregó, borró o recableó algo estructural, cuenta como no respetado.
6. **Cuántas veces hubo que avisar que la forma no se pudo mapear.**

Para que el punto 5 sea medible, el llenado pierde la libertad de rearmar: recibe herramientas de configuración (parámetros, expresiones, listas, acciones) y no de estructura. Si necesita un cambio de forma, lo pide; no lo hace.

El criterio de éxito propuesto: 3 de 3 con un Loop por pedido que envuelva el trabajo, 0 lienzos a medio armar, y 0 avisos de "no se pudo mapear" en el pedido de reclamos.
