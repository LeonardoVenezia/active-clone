# Esqueleto primero

El armado se parte en dos pasadas con un artefacto chico y verificable en el medio: primero la forma, después el contenido. La forma es también la propuesta que el usuario aprueba antes de que se toque el lienzo, así que la robustez y la generalización no son una propuesta aparte: son parte de cómo se lee el pedido.

> **La forma depende del lienzo (26/12).** El esqueleto de esta página describe la forma que el pedido pide, no la que el lienzo puede escribir hoy. Con el lienzo actual:
>
> - **Una Condition tiene una sola salida.** Cuando es falsa, todo lo que está conectado se saltea. Para if/else hacen falta DOS Conditions paralelas (X y NO X). No existe "una rama con dos caminos".
> - **El cuerpo de un Loop son pasos adentro del nodo** (`config.steps`), no nodos conectados, y el validador exige **de 1 a 3 pasos**. Un Loop anidado no se puede escribir.
> - **Una Condition como paso interno de un Loop no ramifica: filtra el elemento** y sigue.
>
> Por eso el ejemplo de reclamos de esta página **no se puede escribir tal cual** hoy: el Loop de pedidos necesitaría cinco o seis pasos y dos ramas. El patrón que el modelo arma (partir la lista con una Fórmula y hacer un Loop por caso, con el filtro adentro) **es la forma correcta con este lienzo**, no un error.
>
> Decidido el 26/12: se amplía el lienzo en dos fases, primero el Loop (sin tope de tres pasos y con Loops anidados) y después la Condition con dos salidas. Hasta que eso esté, el mapeo del esqueleto aceptado a nodos queda en pausa. El que retome esto no tiene que volver a descubrirlo.

## 1. Formato exacto del esqueleto

El modelo devuelve sólo esto, sin parámetros ni fórmulas:

```
{
  "name": "Reclamos de envíos demorados",
  "trigger": { "kind": "schedule", "every": "15 minutos", "what": "buscar mails nuevos con demora" },
  "blocks": [ Block, ... ]
}

Block =
  | { "id": "b1", "kind": "step",   "does": "sacar el número de pedido del asunto o del cuerpo", "app": "gmail" }
  | { "id": "b2", "kind": "loop",   "over": "los pedidos del mail", "as": "pedido", "blocks": [ Block, ... ] }
  | { "id": "b3", "kind": "branch", "on": "el pedido no existe en Tiendanube",
      "then": [ Block, ... ], "else": [ Block, ... ] }
  | { "id": "b4", "kind": "stop",   "why": "no hay nada más que hacer con este pedido" }
```

Reglas del formato: `id` único y corto; `does` es una frase de qué hace, no cómo; `over` nombra una lista que ya existe en ese punto; `app` es una app real del catálogo; `then`/`else` son listas de bloques; `stop` cierra una rama.

## 2. Reglas que verifica el código

Son mecánicas: el código no elige la forma, sólo dice si la forma cumple.

1. Un solo disparador.
2. Todo bloque tiene `id` único, `kind` válido y `does` no vacío (máximo 120 caracteres).
3. `over` referencia un dato producido antes en el esqueleto, o algo que trae el disparador.
4. Si `over` es una lista de elementos (pedidos, mails, filas), el trabajo por elemento va adentro de ese Loop.
5. Una rama que corta el flujo por un elemento va adentro del Loop de ese elemento, no afuera. *(Condicional: escribible recién cuando el Loop admita más pasos y Conditions con dos salidas.)*
6. No hay dos Loops sobre la misma lista. *(Condicional: con el lienzo actual esta regla está al revés de la realidad. Dos Loops sobre la misma lista, o la partición en baldes con un Loop por caso, es la forma correcta para ramificar por elemento con un Loop de 1 a 3 pasos. Se mantiene escrita para cuando el Loop se amplíe, que es cuando vuelve a tener sentido. No se borra.)*
7. Toda `app` y toda acción mencionada existen en el catálogo vivo.
8. Toda app que el pedido nombra aparece al menos una vez.
9. Todo `stop` está dentro de una rama, y toda rama tiene un camino que sigue.
10. Profundidad máxima 5, contada por anidamiento de bloques (Loop → Loop → rama → rama → paso), no por tipo de bloque. El ejemplo de reclamos llega justo a 5: es la profundidad real que pide ese pedido. *(Condicional: con el lienzo actual, sin Loops anidados, la profundidad escribible es menor. El número 5 queda como el techo del esqueleto, no del lienzo.)*
11. Ningún bloque decorativo: cada paso produce un dato o hace una acción.
12. Todo dato que el pedido fija (planilla, canal, umbral, formato de número) tiene un bloque que lo produce o un valor explícito en el esqueleto.

Si algo falla, el modelo recibe la violación concreta y reescribe el esqueleto. Máximo dos vueltas; si sigue fallando, se le muestra al usuario con la parte dudosa marcada en palabras y se le pregunta, en vez de armar sobre una forma rota.

## 3. Qué ve el usuario y qué contesta

Ve la forma en palabras, no nodos:

> Así lo pienso armar: reviso la casilla cada 15 minutos y, por cada mail con demora, saco el número de pedido. Si el mail trae varios pedidos, repito lo mismo con cada uno. Por cada pedido: lo busco en Tiendanube; si no existe, le respondo al cliente que no lo encontramos y corto. Si existe, calculo los días desde que se creó. Con 10 días o más, le ofrezco el reembolso del envío y te aviso por Slack en #reclamos con el número y el monto; entre 5 y 9, le aviso que estamos siguiendo el envío; con menos de 5, no le mando nada. En todos los casos guardo la fila en la planilla Reclamos, que la creo yo con las columnas que pediste, y si el monto pasa los 50.000 la marco prioritaria.
>
> ¿Lo armo así?

Contesta con una de tres: "Sí, dale" / "Cambiá algo" / "Armalo directo".

## 4. Los dos desvíos

**"Cambiá algo".** El usuario lo dice en sus palabras; el modelo reescribe sólo el esqueleto, no el lienzo. Vuelve la forma nueva y la misma pregunta. Hasta tres vueltas; después pregunta un dato concreto en vez de seguir proponiendo.

**Si cierra la pestaña sin contestar.** El trabajo queda en "esperando tu OK", guardado: no arma solo y no se pierde. A los 30 minutos se cierra como "esperando tu OK" (ni fallido ni parcial) sólo para no dejar filas colgadas, y **la propuesta no vence**: si el usuario vuelve a las tres horas y dice "dale", se arma desde el esqueleto guardado, sin volver a planear. Cualquier respuesta ("dale", "cambiá X", "armalo directo") retoma desde ahí.

**"Armalo directo".** Es el escape que ya definimos: no se espera aprobación. El esqueleto se arma y se verifica igual (las reglas 1 a 12 corren siempre), y antes de llenar aparece una línea en el chat, "Lo armo así: …", con el resumen en palabras. El usuario puede cortarlo o cancelar mientras llena. No hay espera ni pregunta.

## 5. Ejemplo completo: reclamos de envíos demorados

```
{
  "name": "Reclamos de envíos demorados",
  "trigger": { "kind": "schedule", "every": "15 minutos", "what": "buscar mails nuevos con demora" },
  "blocks": [
    { "id": "mails", "kind": "step", "does": "traer los mails nuevos de la casilla", "app": "gmail" },
    { "id": "loop-mail", "kind": "loop", "over": "los mails nuevos", "as": "mail", "blocks": [
        { "id": "numeros", "kind": "step", "does": "sacar los números de pedido del asunto o del cuerpo", "app": "gmail" },
        { "id": "loop-pedido", "kind": "loop", "over": "los pedidos de este mail", "as": "pedido", "blocks": [
            { "id": "buscar", "kind": "step", "does": "buscar el pedido en la tienda", "app": "tiendanube" },
            { "id": "existe", "kind": "branch", "on": "el pedido existe",
              "then": [
                { "id": "dias", "kind": "step", "does": "calcular los días desde la creación del pedido", "app": "formula" },
                { "id": "que-hacer", "kind": "branch", "on": "cuántos días pasaron",
                  "then": [
                    { "id": "reembolso", "kind": "step", "does": "ofrecer el reembolso del envío", "app": "gmail" },
                    { "id": "aviso", "kind": "step", "does": "avisar en #reclamos con número y monto", "app": "slack" }
                  ],
                  "else": [
                    { "id": "seguimiento", "kind": "step", "does": "avisar que estamos siguiendo el envío", "app": "gmail" }
                  ] },
                { "id": "fila", "kind": "step", "does": "guardar la fila en la planilla Reclamos y marcarla prioritaria si el monto pasa 50.000", "app": "googlesheets" }
              ],
              "else": [
                { "id": "no-existe", "kind": "step", "does": "responder que no encontramos ese pedido", "app": "gmail" },
                { "id": "corta", "kind": "stop", "why": "no hay nada más que hacer con este pedido" }
              ] }
          ] }
      ] }
  ]
}
```

Lo que este esqueleto cumple y el de hoy no: un solo Loop por pedido, la rama que corta adentro de ese Loop, y el trabajo de cada rama (mail, Slack, planilla) adentro del mismo Loop.

**Ojo: hoy no se puede escribir.** Con el lienzo actual ese Loop de pedidos necesitaría cinco o seis pasos adentro (el tope es tres) y dos ramas por días (una Condition no tiene dos salidas). El esqueleto queda como la forma que el pedido pide, y se podrá escribir cuando el Loop y la Condition se amplíen.

## 6. Ejemplo corto: pedido simple

Pedido: "cuando llega un mail con una factura, guardá el adjunto en Drive y avisame por Slack".

```
{
  "name": "Facturas al día",
  "trigger": { "kind": "schedule", "every": "15 minutos", "what": "buscar mails nuevos con factura" },
  "blocks": [
    { "id": "mails", "kind": "step", "does": "traer los mails nuevos con adjunto", "app": "gmail" },
    { "id": "loop", "kind": "loop", "over": "los mails nuevos", "as": "mail", "blocks": [
        { "id": "guardar", "kind": "step", "does": "guardar el adjunto en la carpeta Facturas", "app": "googledrive" },
        { "id": "avisar", "kind": "step", "does": "avisar por Slack que llegó la factura", "app": "slack" }
    ] }
  ]
}
```

Sin ramas: un disparador, un Loop y dos pasos adentro. La forma corta tiene que poder salir corta; el esqueleto no agrega ceremonia.

## 7. Plan de medición

Seis corridas en serie: tres del pedido de reclamos y tres del pedido simple, con la cuenta QA.

Se mide:
1. Esqueletos que pasan el chequeo a la primera.
2. Esqueletos que pasan después de una vuelta.
3. Esqueletos que salen mal igual (lo dice el chequeo final del lienzo, no el esqueleto).
4. Cuántas veces el usuario corrige la lectura antes de aprobar.
5. Cuántas veces se usa "armalo directo".

La vara de hoy, para comparar: estructura mal en 2 de 3 (una forma 3 sin colapsar y una que ni armó), colapso interviniendo en 1 de 3, y la ronda correctiva sin tocar el lienzo en las dos corridas con error estructural.

El test que corre los dos ejemplos de esta página contra las doce reglas queda en el repo (`tests/agent/skeleton.test.ts`), con el ejemplo de reclamos fijado en cinco niveles de anidamiento: si la especificación se contradice, se descubre ahí y no en producción.

Criterio de éxito propuesto: al menos 2 de 3 con estructura correcta sin que intervenga el colapso, ningún lienzo a medio armar, y ninguna corrección del usuario en el pedido que ya trae todos los datos.
