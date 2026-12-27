export type Bloque =
  | { tipo: "parrafo"; texto: string }
  | { tipo: "subtitulo"; texto: string }
  | { tipo: "lista"; items: readonly string[] }
  | { tipo: "codigo"; texto: string };

export type Articulo = {
  slug: string;
  titulo: string;
  descripcion: string;
  resumen: string;
  publicado: string;
  actualizado: string;
  lectura: number;
  bloques: readonly Bloque[];
};

const AUTOMATIZAR_PRIMERO: Articulo = {
  slug: "que-automatizar-primero-en-una-pyme",
  titulo: "Qué automatizar primero en una pyme (y qué dejar para después)",
  descripcion:
    "Los tres filtros para elegir el primer proceso a automatizar, seis casos típicos en una pyme argentina y las señales de que un proceso todavía no está listo.",
  resumen:
    "Elegir mal el primer proceso es la forma más común de perder meses. Tres filtros, seis casos típicos y una lista de lo que conviene dejar para después.",
  publicado: "2026-12-25",
  actualizado: "2026-12-25",
  lectura: 6,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "La mayoría de los proyectos de automatización que salen mal no fallan por la herramienta. Fallan porque el primer proceso elegido no era automatizable todavía: cambia todas las semanas, depende del criterio de una persona o los datos que necesita no están en ningún sistema al que se pueda llegar.",
    },
    {
      tipo: "parrafo",
      texto:
        "Antes de mirar herramientas conviene pasar el proceso por tres filtros. Si el proceso no los pasa, no es un problema de software: es un proceso que primero hay que ordenar.",
    },
    { tipo: "subtitulo", texto: "Los tres filtros" },
    {
      tipo: "lista",
      items: [
        "Frecuencia: pasa muchas veces por semana y siempre más o menos igual. Un proceso que ocurre dos veces por mes casi nunca justifica el trabajo de automatizarlo.",
        "Regla explícita: alguien puede escribir en tres o cuatro líneas qué hacer con cada caso. Si la respuesta honesta es «depende», todavía no hay regla, hay criterio.",
        "Datos accesibles: la información que necesita el proceso está en un sistema con API (Mercado Libre, Tiendanube, Mercado Pago, el sistema de facturación) y no solo en la cabeza de alguien o en un cuaderno.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "Un proceso que pasa los tres filtros se puede automatizar con un workflow: un disparador que lo arranca, una serie de pasos que hacen el trabajo y un registro de qué pasó en cada corrida.",
    },
    {
      tipo: "subtitulo",
      texto: "Seis procesos que suelen pasar los tres filtros",
    },
    {
      tipo: "parrafo",
      texto:
        "Estos son los casos que aparecen una y otra vez en comercios y empresas chicas que venden por canales digitales. No son los únicos, pero sirven para reconocer el patrón.",
    },
    {
      tipo: "lista",
      items: [
        "Pedidos de varios canales en un solo lugar: cada venta de Mercado Libre o Tiendanube se copia a una planilla o a la base del proyecto, con número, fecha, cliente y estado. Sirve para dejar de abrir tres paneles para responder una pregunta simple.",
        "Stock compartido: cuando se vende una unidad en un canal, se descuenta en el otro. Es el caso clásico de error caro: vender algo que ya no está.",
        "Conciliación de pagos: se comparan los movimientos de Mercado Pago con los pedidos del día y se marcan las diferencias. No decide qué hacer con la diferencia: la marca para que alguien la mire.",
        "Facturación después de la venta: la venta dispara la emisión del comprobante en ARCA y guarda el número y el estado en el pedido. Es un proceso con reglas claras y muy repetitivo.",
        "Envíos: se genera la etiqueta en Envíopack, Zipnova o Correo Argentino y se guarda el seguimiento en el pedido. El cliente deja de preguntar dónde está su paquete porque el dato ya está en un solo lugar.",
        "Consultas de WhatsApp Business: se clasifica la consulta, se responde lo que tiene respuesta fija y se deriva lo que necesita a una persona. El objetivo no es contestar todo automáticamente, es que ninguna consulta quede sin dueño.",
      ],
    },
    { tipo: "subtitulo", texto: "Qué dejar para después" },
    {
      tipo: "lista",
      items: [
        "Procesos que mueven plata sin aprobación: si el flujo puede cobrar, reembolsar o transferir, necesita un paso de aprobación humana o un límite explícito. Automatizar el movimiento y la decisión al mismo tiempo es pedirle demasiado al primer intento.",
        "Procesos sin regla escrita: si dos personas del equipo resuelven el mismo caso distinto, el workflow va a copiar una de las dos versiones y nadie va a saber cuál.",
        "Procesos que cambian todas las semanas: un workflow es barato de correr y caro de rehacer. Si el proceso todavía se está definiendo, primero se define.",
        "Procesos sin registro: si no podés ver qué hizo el flujo, con qué datos y cuándo falló, no conviene automatizarlo. El historial no es un extra: es lo que permite confiar en la corrida de mañana.",
      ],
    },
    { tipo: "subtitulo", texto: "Cómo se ve un workflow sano" },
    {
      tipo: "parrafo",
      texto:
        "Un workflow sano tiene cuatro partes: un disparador que lo arranca (un evento, un horario o un botón), una validación que decide si los datos alcanzan, una acción que hace el trabajo y un registro que deja el resultado guardado. Si falta el registro, el flujo funciona hasta el día que falla y nadie se entera.",
    },
    {
      tipo: "parrafo",
      texto:
        "Dos decisiones más hacen la diferencia entre un flujo que aguanta y uno que hay que apagar. La primera es qué hacer cuando un paso falla: frenar todo o seguir con el resto y marcar el error. La segunda es dónde va el resultado: en la base del proyecto, en una planilla o en el sistema de origen.",
    },
    { tipo: "subtitulo", texto: "Cómo saber si sirvió" },
    {
      tipo: "parrafo",
      texto:
        "No hace falta un tablero complicado. Alcanza con tres números que se pueden sacar del historial de corridas: cuántas veces corrió, cuántas terminaron con error y cuánto tiempo se tardaba antes haciendo lo mismo a mano. El tercero es el único que requiere preguntarle a la persona que lo hacía, y es el que mejor explica si el cambio valió la pena.",
    },
    {
      tipo: "parrafo",
      texto:
        "El primer workflow no tiene que ser el más ambicioso. Tiene que ser el que más veces se repite, el que menos criterio necesita y el que deja un registro que alguien pueda leer. Después de ese, el segundo es mucho más fácil de elegir.",
    },
  ],
};

const MCP_EN_PRACTICA: Articulo = {
  slug: "mcp-como-un-agente-ejecuta-un-workflow",
  titulo: "MCP en la práctica: cómo un agente de IA ejecuta un workflow",
  descripcion:
    "Qué es el Model Context Protocol, cómo expone un servidor sus herramientas y cómo se conecta un agente a workflows reales: autenticación, alcance, ejemplo de llamada y límites.",
  resumen:
    "Un agente que solo escribe no cambia nada en el negocio. MCP es la pieza que le da manos: un protocolo abierto para que el modelo descubra y ejecute herramientas. Así se ve del lado de un servidor de workflows.",
  publicado: "2026-12-25",
  actualizado: "2026-12-25",
  lectura: 7,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "Un agente de IA que redacta un correo es útil. Un agente que además crea el pedido, descuenta el stock y deja el registro de lo que hizo empieza a reemplazar trabajo. La diferencia entre las dos cosas no está en el modelo: está en las herramientas que tiene disponibles y en cómo las descubre.",
    },
    {
      tipo: "parrafo",
      texto:
        "El Model Context Protocol (MCP) es un protocolo abierto que estandariza esa conexión. Un servidor MCP publica un conjunto de herramientas con nombre, descripción y esquema de parámetros; un cliente MCP (el agente) las lista, elige cuál usar y recibe el resultado. El protocolo se apoya en JSON-RPC 2.0 y define un ciclo de vida simple: inicializar, listar herramientas, llamarlas.",
    },
    { tipo: "subtitulo", texto: "Qué publica un servidor MCP" },
    {
      tipo: "parrafo",
      texto:
        "La pieza central son las herramientas. Cada una tiene un nombre estable, una descripción en lenguaje natural y un esquema de entrada. La descripción no es decorativa: es lo que el modelo lee para decidir cuándo usarla. Un esquema claro y una descripción que dice para qué sirve y qué devuelve valen más que diez herramientas con nombres parecidos.",
    },
    {
      tipo: "lista",
      items: [
        "Herramientas: acciones que el agente puede ejecutar, con parámetros validados por esquema.",
        "Autenticación: el servidor decide quién es el que llama antes de ejecutar cualquier cosa.",
        "Alcance: qué puede tocar esa credencial. Es la parte que más se descuida y la que más importa.",
      ],
    },
    { tipo: "subtitulo", texto: "Cómo se conecta un agente a un workflow" },
    {
      tipo: "parrafo",
      texto:
        "En active-clone el servidor MCP vive en POST /api/mcp, sobre HTTP, sin sesión ni streaming: cada pedido es independiente y se autentica con una API key de la cuenta en el encabezado Authorization. La empresa sale de la membresía del usuario dueño de la clave, nunca del cuerpo del pedido; si la cuenta pertenece a más de una empresa, se elige con el encabezado X-empresa.",
    },
    {
      tipo: "parrafo",
      texto:
        "Con eso, un agente puede listar los workflows a los que tiene acceso, ejecutar uno, leer cómo terminó, definir campos de datos, guardar y listar registros, y publicar o leer una página. La idea es que el agente no solo proponga el proceso: lo corra y después pueda contar qué pasó.",
    },
    { tipo: "subtitulo", texto: "Una llamada, en concreto" },
    {
      tipo: "parrafo",
      texto:
        "El ciclo arranca con la inicialización y el listado de herramientas. Después, ejecutar un workflow es una llamada con el identificador del workflow y, si el disparador es manual, los datos de entrada.",
    },
    {
      tipo: "codigo",
      texto: `POST /api/mcp
Authorization: Bearer wfb_...
Content-Type: application/json

{"jsonrpc":"2.0","id":2,"method":"tools/call",
 "params":{"name":"workflow_ejecutar",
           "arguments":{"workflowId":"wf_123","entrada":{"sku":"A-1"}}}}`,
    },
    {
      tipo: "parrafo",
      texto:
        "La respuesta trae el identificador de la ejecución. Con workflow_historial el agente consulta esa corrida y ve el estado de cada paso, la duración y el error si lo hubo. Ahí termina el ciclo: el agente ejecutó, verificó y puede reportar con datos en vez de con suposiciones.",
    },
    { tipo: "subtitulo", texto: "Seguridad: la clave es la autoridad" },
    {
      tipo: "parrafo",
      texto:
        "Una API key de MCP tiene la misma autoridad que la cuenta que la generó. Si un workflow mueve dinero, un agente con esa clave puede dispararlo. En la primera versión no hay claves de solo lectura, así que la recomendación es concreta: una clave por agente, rotarla cuando el agente cambia de manos y no darle a un agente más alcance del que necesita para la tarea que tiene asignada.",
    },
    {
      tipo: "parrafo",
      texto:
        "El otro límite es de diseño y conviene decirlo: el agente decide cuándo llamar, pero no ejecuta la lógica del proceso. La lógica vive en el workflow, que valida los datos, aplica las reglas y deja el registro. Esa separación es lo que hace que el resultado sea auditable: se puede reconstruir qué pasó sin depender de lo que el modelo recuerde de la conversación.",
    },
    { tipo: "subtitulo", texto: "Qué no resuelve MCP" },
    {
      tipo: "lista",
      items: [
        "No reemplaza la definición del proceso: si las reglas no están escritas, el agente va a improvisar sobre el workflow y no sobre el negocio.",
        "No garantiza que el agente elija bien la herramienta: eso depende de las descripciones y del modelo.",
        "No es streaming en esta versión: cada llamada es un pedido y una respuesta, y los payloads grandes del historial vienen recortados.",
        "No es un sistema de permisos por herramienta: el alcance es por clave y por empresa.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "MCP sirve para lo que los agentes hacen mal solos: tocar sistemas reales y dejar constancia. Cuando el protocolo está bien implementado, el agente deja de ser un asistente que opina y pasa a ser una parte más del proceso, con las mismas reglas y el mismo historial que cualquier otro paso.",
    },
  ],
};

const STOCK_COMPARTIDO: Articulo = {
  slug: "stock-compartido-entre-mercado-libre-y-tiendanube",
  titulo:
    "Stock compartido entre Mercado Libre y Tiendanube: qué se puede automatizar y qué no",
  descripcion:
    "Cómo se sincroniza el stock entre dos canales sin vender lo que no hay: qué datos hacen falta, dónde se rompe y qué tiene que quedar registrado.",
  resumen:
    "Cómo se sincroniza el stock entre dos canales sin vender lo que no hay: qué datos hacen falta, dónde se rompe y qué tiene que quedar registrado.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 5,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "Vender el mismo producto en dos canales parece simple hasta la primera venta cruzada: se vende en Mercado Libre una unidad que ya no está porque se vendió en Tiendanube diez minutos antes. El problema no es la venta, es que los dos sistemas no saben del otro.",
    },
    {
      tipo: "parrafo",
      texto:
        "Automatizar el stock compartido es uno de los primeros procesos que conviene resolver, porque el error se paga en cancelaciones, reputación y clientes que no vuelven.",
    },
    {
      tipo: "subtitulo",
      texto: 'Qué significa "stock compartido" en la práctica',
    },
    {
      tipo: "parrafo",
      texto:
        "Un workflow que mantiene el stock de un producto alineado entre canales hace cuatro cosas:",
    },
    {
      tipo: "parrafo",
      texto:
        "1. Escucha la venta en el canal A. 2. Descuenta esa unidad en el canal B. 3. Registra qué pasó, con qué números y cuándo. 4. Avisa cuando algo no cierra.",
    },
    {
      tipo: "parrafo",
      texto:
        "La cuarta es la que casi nunca se implementa y la que hace la diferencia: si el flujo falla en silencio, el stock queda mal y nadie se entera hasta que hay un pedido sin mercadería.",
    },
    {
      tipo: "subtitulo",
      texto: "Los datos que hacen falta",
    },
    {
      tipo: "parrafo",
      texto: "Antes de armar nada hay que resolver tres cosas:",
    },
    {
      tipo: "lista",
      items: [
        "**La equivalencia de productos.** Mercado Libre identifica por `item_id`, Tiendanube por variante. Si los dos canales no comparten un código propio (SKU), hay que mantener una tabla de equivalencias: qué `item_id` corresponde a qué variante. Sin esa tabla, el flujo adivina, y adivinar con stock es caro.",
        "**De dónde sale el número verdadero.** ¿El stock real está en el depósito, en uno de los canales, o en un sistema aparte? Si el número vive en el canal A, el flujo tiene que leer de ahí y escribir en el otro; si vive en un sistema propio, los dos canales son destinos.",
        "**Qué pasa cuando no hay stock.** Pausar la publicación, bajar la cantidad a cero o dejar vender con aviso. Son tres decisiones de negocio distintas y el flujo tiene que hacer exactamente una.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Cómo se ve el flujo",
    },
    {
      tipo: "parrafo",
      texto: "Un caso típico, con el stock viviendo en el sistema propio:",
    },
    {
      tipo: "lista",
      items: [
        "**Disparador:** se registra una venta en Mercado Libre o en Tiendanube.",
        "**Paso 1:** se busca el producto por SKU en la tabla de equivalencias. Si no aparece, se marca el error y no se toca ningún canal.",
        "**Paso 2:** se calcula el stock nuevo (stock actual menos unidades vendidas).",
        "**Paso 3:** se escribe en el canal que no vendió. Si el número queda en cero o negativo, se pausa la publicación en ese canal.",
        "**Paso 4:** se guarda la operación con fecha, canal de origen, canal actualizado, cantidad anterior y cantidad nueva.",
        "**Paso 5:** si algún paso falla, se avisa a la persona responsable con el detalle, en vez de reintentar a ciegas.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "Ese último punto es una decisión de diseño, no un detalle: un flujo que reintenta solo puede duplicar descuentos. Es mejor frenar y avisar.",
    },
    {
      tipo: "subtitulo",
      texto: "Dónde se rompe",
    },
    {
      tipo: "lista",
      items: [
        "**Ventas simultáneas.** Dos ventas en el mismo minuto en canales distintos. Si el flujo lee el stock antes de escribir el de la otra venta, descuenta dos veces sobre el mismo número. La solución es que la escritura sea atómica y que el flujo lea el stock inmediatamente antes de escribir, no al principio.",
        "**Productos sin equivalencia.** Publicaciones nuevas que nadie cargó en la tabla. El flujo tiene que detectarlas y listarlas, no ignorarlas.",
        "**Publicaciones pausadas.** Un producto pausado no se puede actualizar igual que uno activo; hay que decidir si se reactiva o queda pausado cuando vuelve el stock.",
        "**Cambios de precio y stock hechos a mano.** Alguien ajusta el stock en el panel del canal y el flujo lo pisa en la próxima venta. Si el número verdadero no está definido, esto pasa todas las semanas.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué mirar para saber si funciona",
    },
    {
      tipo: "lista",
      items: [
        "Cantidad de corridas y cantidad de corridas con error, por canal.",
        "Diferencias detectadas entre canales: cuántas veces el stock no coincidía y por qué.",
        "Tiempo entre la venta y la actualización del otro canal. Si es de minutos, el riesgo de vender de más sigue abierto.",
        "Productos sin equivalencia: la lista tiene que tender a cero.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Lo que este flujo no resuelve",
    },
    {
      tipo: "parrafo",
      texto:
        "No decide qué hacer con una venta que ya se hizo sin stock (cancelar, reponer, ofrecer otro producto). No reemplaza el control físico del depósito. Y no arregla un catálogo desordenado: si los productos no tienen un código común, primero hay que ordenar el catálogo y después automatizar.",
    },
    {
      tipo: "parrafo",
      texto:
        "El orden correcto es ese: definir el número verdadero, ordenar las equivalencias, y recién entonces automatizar el descuento entre canales.",
    },
  ],
};

const CONCILIAR_PAGOS: Articulo = {
  slug: "conciliar-pagos-mercado-pago-contra-pedidos",
  titulo:
    "Conciliar los pagos de Mercado Pago contra los pedidos: cuándo conviene automatizarlo",
  descripcion:
    "Por qué el número que entra nunca coincide con el que facturaste, qué datos hacen falta para conciliar y dónde se rompe el flujo.",
  resumen:
    "Por qué el número que entra nunca coincide con el que facturaste, qué datos hacen falta para conciliar y dónde se rompe el flujo.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 5,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "Todos los meses alguien abre el panel de Mercado Pago, exporta los movimientos, los pega en una planilla y los cruza a mano contra los pedidos. Es un trabajo de horas, siempre con la misma forma, y siempre con la misma discusión al final: por qué el total no coincide.",
    },
    {
      tipo: "parrafo",
      texto:
        "Automatizar la conciliación no es automatizar el cobro. Es automatizar el cruce: comparar dos listas, marcar las diferencias y dejar el resultado donde alguien lo pueda mirar.",
    },
    {
      tipo: "subtitulo",
      texto: "Por qué el número nunca cierra solo",
    },
    {
      tipo: "parrafo",
      texto:
        "El importe que entra en la cuenta no es el importe del pedido. Entre uno y otro hay al menos cuatro cosas:",
    },
    {
      tipo: "lista",
      items: [
        "**La comisión.** Mercado Pago cobra por transacción; el neto es menor que el bruto y el porcentaje depende del medio de pago y del plazo elegido.",
        "**El plazo de acreditación.** El dinero puede estar aprobado y no estar disponible todavía.",
        "**Los reembolsos y contracargos.** Un pago aprobado puede revertirse días después.",
        "**Los pagos que no son pedidos.** Cargas de saldo, ajustes, devoluciones manuales.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        'Por eso una conciliación que compara "total cobrado" contra "total vendido" siempre va a fallar. Lo que hay que comparar es pago por pago, con su identificador.',
    },
    {
      tipo: "subtitulo",
      texto: "Los datos que hacen falta",
    },
    {
      tipo: "lista",
      items: [
        "**Identificador del pago** en Mercado Pago.",
        "**Referencia externa**: el dato que el pedido le dejó al pago cuando se creó. Si no existe, el cruce se hace por importe y fecha, que es donde empiezan los errores.",
        "**Importe bruto, comisión e importe neto**, por separado.",
        "**Estado del pago** (aprobado, pendiente, rechazado, reembolsado) y fecha de cada cambio.",
        "**Estado del pedido** en el sistema propio.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "Si el pedido no guarda la referencia externa del pago, ese es el primer trabajo: agregarla antes de automatizar nada.",
    },
    {
      tipo: "subtitulo",
      texto: "Cómo se ve el flujo",
    },
    {
      tipo: "lista",
      items: [
        "**Disparador:** una vez por día, a una hora fija, o cada vez que se acredita un pago.",
        "**Paso 1:** se traen los pagos del período y los pedidos del período.",
        "**Paso 2:** se cruzan por referencia externa. Los que cruzan pasan al control de importe.",
        "**Paso 3:** se comparan importes netos. Si la diferencia supera el margen que se definió, se marca.",
        "**Paso 4:** se listan tres grupos: pagos sin pedido, pedidos sin pago y diferencias de importe.",
        "**Paso 5:** el resultado se guarda y se avisa a la persona responsable, con el detalle de cada caso.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "El flujo no decide qué hacer con la diferencia. La marca. Esa separación es lo que hace que la conciliación sea confiable: la máquina cruza, la persona resuelve.",
    },
    {
      tipo: "subtitulo",
      texto: "Dónde se rompe",
    },
    {
      tipo: "lista",
      items: [
        "**Pagos sin referencia externa.** Pedidos cargados a mano o links de pago creados sin asociación. Si son muchos, hay que arreglar el origen antes que el flujo.",
        "**Un pedido, dos pagos.** Pago parcial o intento rechazado seguido de uno aprobado. El cruce tiene que sumar por pedido, no asumir uno a uno.",
        "**Reembolsos posteriores.** Un pago aprobado en el período puede revertirse después del cierre. Si el flujo no vuelve a mirar los estados, la planilla queda vieja.",
        "**Zona horaria y cortes de día.** Un pago de las 23:50 puede caer en el día siguiente según el sistema. Hay que fijar el criterio y escribirlo.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué mirar para saber si funciona",
    },
    {
      tipo: "lista",
      items: [
        "Cantidad de pagos cruzados automáticamente contra el total del período. Si el porcentaje es bajo, el problema son las referencias, no el flujo.",
        "Diferencias de importe detectadas y su causa más frecuente.",
        "Tiempo que tarda el cierre: de horas a minutos es el resultado esperado.",
        "Cuántas diferencias quedan abiertas al final del mes.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué no resuelve",
    },
    {
      tipo: "parrafo",
      texto:
        "No reemplaza la conciliación contable ni la imputación impositiva. No corrige pedidos mal cargados. Y no decide si una diferencia se acepta o se reclama: eso es criterio de negocio, y conviene que quede escrito antes de automatizar, porque el flujo va a marcar todo lo que no cierre.",
    },
  ],
};

const FACTURAR_ARCA: Articulo = {
  slug: "facturar-en-arca-despues-de-la-venta",
  titulo: "Facturar en ARCA después de la venta: qué automatizar y qué no",
  descripcion:
    "Cómo se arma un flujo que emite el comprobante cuando entra la venta: requisitos previos, datos que suelen faltar, idempotencia y errores típicos.",
  resumen:
    "Cómo se arma un flujo que emite el comprobante cuando entra la venta: requisitos previos, datos que suelen faltar, idempotencia y errores típicos.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 5,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "Emitir el comprobante es uno de los pasos más repetitivos de una venta y uno de los más fáciles de olvidar. Cuando se factura tarde aparecen los reclamos; cuando se factura dos veces, aparece el problema contable.",
    },
    {
      tipo: "parrafo",
      texto:
        "Automatizar la emisión tiene sentido cuando la venta ya ocurre en un sistema (Mercado Libre, Tiendanube, un formulario) y el comprobante se emite siempre igual. Lo que hay que resolver antes no es el flujo, son los requisitos.",
    },
    {
      tipo: "subtitulo",
      texto: "Lo que hay que tener resuelto antes",
    },
    {
      tipo: "lista",
      items: [
        "**CUIT y punto de venta.** El comprobante se emite contra un punto de venta habilitado; si el punto de venta no está o está mal, el flujo falla en el peor momento.",
        "**Certificado y credenciales.** El acceso al servicio de facturación se autentica con un certificado propio. Ese certificado vence: el flujo tiene que avisar antes del vencimiento, no fallar el día que vence.",
        "**Condición frente al IVA del comprador.** Define el tipo de comprobante. Si el dato no está, no se puede emitir el comprobante correcto.",
        "**Datos fiscales del comprador.** Razón social, CUIT y condición. Es el dato que más falta: muchos canales de venta no lo piden.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "El dato que siempre falta",
    },
    {
      tipo: "parrafo",
      texto:
        "En una venta online, el comprador deja nombre, dirección y teléfono, pero no siempre deja CUIT ni condición frente al IVA. Sin esos datos solo se puede emitir un comprobante a consumidor final.",
    },
    {
      tipo: "parrafo",
      texto:
        "La decisión de negocio es previa al flujo: ¿se factura a consumidor final por defecto, se le pide el dato al comprador antes de emitir, o se factura distinto según el monto? Cualquiera de las tres puede estar bien, pero el flujo tiene que hacer una, no improvisar.",
    },
    {
      tipo: "subtitulo",
      texto: "Cómo se ve el flujo",
    },
    {
      tipo: "lista",
      items: [
        '**Disparador:** se registra una venta con estado "pagada".',
        "**Paso 1:** se validan los datos fiscales. Si falta algo y la regla lo exige, el flujo frena y pide el dato, en vez de emitir mal.",
        "**Paso 2:** se emite el comprobante con el punto de venta y el tipo que corresponden.",
        "**Paso 3:** se guarda en el pedido el número de comprobante, el CAE y la fecha.",
        "**Paso 4:** se envía el comprobante al comprador, si el proceso lo incluye.",
        "**Paso 5:** si la emisión falla, se registra el error y se avisa. No se reintenta a ciegas.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Idempotencia: la regla que evita el desastre",
    },
    {
      tipo: "parrafo",
      texto:
        "El riesgo real de automatizar facturación no es que falle: es que emita dos veces. Pasa cuando el flujo se reintenta, cuando el disparador se duplica o cuando alguien corre el proceso a mano además del automático.",
    },
    {
      tipo: "parrafo",
      texto:
        "La protección es simple: antes de emitir, verificar si el pedido ya tiene número de comprobante. Si lo tiene, no se emite de nuevo. Esa verificación tiene que estar en el flujo, no en la cabeza de quien lo corre.",
    },
    {
      tipo: "subtitulo",
      texto: "Errores típicos",
    },
    {
      tipo: "lista",
      items: [
        "**Certificado vencido.** El flujo funciona durante meses y un día deja de emitir. Con un aviso previo, se renueva a tiempo.",
        "**Punto de venta sin habilitar para el tipo de comprobante.** Falla siempre, con un mensaje que no explica nada.",
        "**Importes con redondeo distinto.** El total del pedido y la suma de ítems no coinciden por centavos y la emisión rechaza.",
        "**Ventas en moneda extranjera.** Requieren un tratamiento distinto y no conviene que caigan en el mismo camino sin revisión.",
        "**Notas de crédito.** No se automatizan igual que las facturas: una nota de crédito responde a un caso (devolución, error, ajuste) que alguien tiene que decidir.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué mirar para saber si funciona",
    },
    {
      tipo: "lista",
      items: [
        "Comprobantes emitidos contra ventas del período. La diferencia tiene que tender a cero.",
        "Emisiones fallidas y su causa.",
        "Tiempo entre la venta y el comprobante.",
        "Avisos de vencimiento del certificado.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué no resuelve",
    },
    {
      tipo: "parrafo",
      texto:
        "No reemplaza al contador ni decide el tratamiento impositivo. No corrige ventas mal cargadas y no emite notas de crédito por su cuenta. Lo que hace es que ninguna venta quede sin comprobante y que el dato quede guardado en el pedido, que es exactamente lo que después se necesita para cerrar el mes.",
    },
  ],
};

const ETIQUETAS_ENVIOS: Articulo = {
  slug: "etiquetas-y-seguimiento-de-envios",
  titulo:
    "Etiquetas y seguimiento de envíos: qué se automatiza y qué queda en manos de la logística",
  descripcion:
    "Cómo se arma un flujo que genera la etiqueta, guarda el seguimiento y avisa al comprador, y por qué el estado del envío no siempre es el que muestra el sistema.",
  resumen:
    "Cómo se arma un flujo que genera la etiqueta, guarda el seguimiento y avisa al comprador, y por qué el estado del envío no siempre es el que muestra el sistema.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 4,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "Generar la etiqueta de un envío es un proceso corto, repetitivo y con muchos datos en juego: peso, dimensiones, código postal, servicio, dirección. Cuando se hace a mano, el error típico no es grave pero sí caro: la etiqueta se genera con el peso equivocado, el envío se cobra distinto y alguien tiene que reclamar.",
    },
    {
      tipo: "parrafo",
      texto:
        "Automatizarlo sirve, sobre todo, para dos cosas: que la etiqueta salga siempre con los mismos datos y que el número de seguimiento termine guardado en el pedido, en vez de vivir en un correo.",
    },
    {
      tipo: "subtitulo",
      texto: "Qué se puede automatizar",
    },
    {
      tipo: "lista",
      items: [
        "**Crear el envío** a partir de un pedido pagado, con los datos que ya están cargados.",
        "**Generar la etiqueta** y guardarla donde alguien la pueda imprimir.",
        "**Guardar el número de seguimiento** en el pedido.",
        "**Avisar al comprador** que el pedido salió, con el link de seguimiento.",
        "**Consultar el estado** y registrarlo cuando cambia.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué no se puede automatizar",
    },
    {
      tipo: "lista",
      items: [
        "**La disponibilidad del servicio.** Si el transportista no cubre la zona o no tiene servicio para ese bulto, el flujo no lo resuelve: tiene que detectarlo y avisar.",
        "**El pesaje real.** El peso declarado es el que carga alguien. Si el paquete pesa distinto, el costo cambia y eso se descubre en el mostrador.",
        "**La entrega.** El estado que informa el transportista es el que hay; el flujo lo copia, no lo mejora.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Los datos que hacen falta",
    },
    {
      tipo: "lista",
      items: [
        "Dirección completa y normalizada, con código postal válido.",
        "Peso y dimensiones del bulto.",
        "Servicio contratado (domicilio, sucursal, express).",
        "Datos del remitente y del punto de despacho.",
        "Identificador del pedido, para que el seguimiento quede asociado.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "La dirección es el punto más frágil de todo el proceso. Un código postal mal cargado hace que la cotización sea otra y que la etiqueta salga con un servicio que no corresponde.",
    },
    {
      tipo: "subtitulo",
      texto: "Cómo se ve el flujo",
    },
    {
      tipo: "lista",
      items: [
        '**Disparador:** pedido pagado y marcado como "listo para despachar".',
        "**Paso 1:** se valida la dirección y el peso. Si falta algo, el flujo frena y avisa.",
        "**Paso 2:** se cotiza el envío y se elige el servicio según la regla definida (el más barato, el que ya pagó el comprador, el que corresponde por zona).",
        "**Paso 3:** se crea el envío y se genera la etiqueta.",
        "**Paso 4:** se guarda el número de seguimiento y el link en el pedido.",
        "**Paso 5:** se avisa al comprador.",
        "**Paso 6:** se consulta el estado cada cierto tiempo y se registra cada cambio.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Dónde se rompe",
    },
    {
      tipo: "lista",
      items: [
        "**Pedidos con varios bultos.** El flujo tiene que saber si crea un envío por bulto o uno solo; si no está definido, duplica o pierde etiquetas.",
        "**Direcciones que el transportista rechaza.** El error vuelve con un código; si el flujo no lo interpreta, el pedido queda en un limbo silencioso.",
        "**Cancelaciones.** Un pedido cancelado después de generar la etiqueta necesita anulación. Si no está previsto, se paga un envío que no sale.",
        "**Cambios de servicio.** El comprador pagó un servicio y el flujo elige otro. Es una decisión de negocio: mantener lo pagado o ajustar y avisar.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué mirar para saber si funciona",
    },
    {
      tipo: "lista",
      items: [
        "Envíos generados contra pedidos despachados.",
        "Etiquetas anuladas y su motivo.",
        "Envíos con error de dirección o de servicio.",
        "Tiempo entre el pedido pagado y la etiqueta generada.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué no resuelve",
    },
    {
      tipo: "parrafo",
      texto:
        "No reemplaza el control del depósito ni la relación con el transportista. No decide qué hacer cuando el envío se pierde. Lo que hace es que cada pedido tenga su etiqueta, su seguimiento y su registro, sin que nadie tenga que copiar números de un correo a otro sistema.",
    },
  ],
};

const WHATSAPP_DERIVAR: Articulo = {
  slug: "whatsapp-business-que-responder-y-que-derivar",
  titulo:
    "WhatsApp Business: qué responder automáticamente y qué derivar a una persona",
  descripcion:
    "El límite entre automatizar consultas y perder un cliente: qué consultas se pueden responder solas, cuáles necesitan a alguien y cómo se registra cada caso.",
  resumen:
    "El límite entre automatizar consultas y perder un cliente: qué consultas se pueden responder solas, cuáles necesitan a alguien y cómo se registra cada caso.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 4,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "El error más común al automatizar WhatsApp es intentar responder todo. El segundo es no responder nada y dejar que el cliente escriba tres veces.",
    },
    {
      tipo: "parrafo",
      texto:
        'La pregunta correcta no es "¿puedo automatizar la atención?", sino "¿qué consultas tienen una respuesta única y verificable?". Esas se automatizan. El resto se deriva rápido y con contexto, que es lo que hace la diferencia entre un cliente que espera y un cliente que se va.',
    },
    {
      tipo: "subtitulo",
      texto: "Consultas que se pueden responder solas",
    },
    {
      tipo: "lista",
      items: [
        "**Estado de un pedido.** Si el flujo puede consultar el pedido y el envío, la respuesta es un dato, no una opinión.",
        "**Precio y stock de un producto publicado.** Siempre que la respuesta salga del catálogo y no de una lista escrita a mano.",
        "**Horarios, direcciones y formas de pago.** Información fija, que no cambia sin que alguien la actualice.",
        "**Cómo hacer algo que ya está explicado**: cambiar una dirección antes del despacho, pedir una factura, usar un cupón.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Consultas que hay que derivar",
    },
    {
      tipo: "lista",
      items: [
        "**Reclamos.** Un producto que llegó mal, un envío demorado, un cobro que no coincide. Aunque la respuesta sea estándar, el cliente necesita saber que hay una persona mirando su caso.",
        "**Cambios y devoluciones.** Implican una decisión con consecuencias (plata, stock, logística).",
        "**Cualquier cosa con dinero.** Un reintegro, un descuento especial, un pago que no aparece.",
        "**Consultas que el flujo no entiende.** Si la clasificación no llega a un umbral, se deriva. Adivinar es peor que derivar.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Cómo se ve el flujo",
    },
    {
      tipo: "lista",
      items: [
        "**Disparador:** entra un mensaje nuevo.",
        "**Paso 1:** se clasifica la consulta en un conjunto cerrado de temas: estado de pedido, precio o stock, información general, reclamo, otro.",
        "**Paso 2:** si el tema es de respuesta automática, se busca el dato y se responde con la fuente.",
        "**Paso 3:** si no lo es, se deriva a la persona que corresponde, con el resumen de la conversación y el pedido asociado.",
        "**Paso 4:** se registra todo: tema, si se respondió solo, si se derivó, a quién y cuándo.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "Ese registro es lo que permite mejorar el sistema: con el tiempo se ve qué temas nuevos aparecen y cuáles se derivan siempre, que son los candidatos a automatizar después.",
    },
    {
      tipo: "subtitulo",
      texto: "Las reglas de la plataforma, antes que el flujo",
    },
    {
      tipo: "parrafo",
      texto:
        "WhatsApp tiene reglas propias sobre plantillas, ventanas de atención y tipos de mensaje, y cambian con el tiempo. Antes de diseñar el flujo hay que verificar las reglas vigentes del proveedor, porque un flujo perfecto que manda el mensaje equivocado en el momento equivocado se bloquea.",
    },
    {
      tipo: "parrafo",
      texto:
        "Lo mismo con los límites de envío: no es lo mismo responder a alguien que escribió primero que iniciar una conversación.",
    },
    {
      tipo: "subtitulo",
      texto: "Dónde se rompe",
    },
    {
      tipo: "lista",
      items: [
        '**Clasificación demasiado fina.** Veinte temas que nadie mantiene terminan en "otro" la mitad de las veces. Mejor cinco temas y derivar el resto.',
        '**Respuestas que prometen.** "Tu pedido llega mañana" cuando el sistema dice "en camino". La respuesta tiene que copiar el estado, no interpretarlo.',
        '**Derivaciones sin contexto.** Si la persona recibe "un cliente consulta" sin el pedido ni el historial, la automatización solo movió el trabajo.',
        "**Horarios.** Un flujo que deriva a las 23:00 a alguien que no está trabajando necesita un mensaje que lo diga.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué mirar para saber si funciona",
    },
    {
      tipo: "lista",
      items: [
        "Porcentaje de consultas respondidas sin intervención, por tema.",
        "Tiempo hasta la primera respuesta, automática o humana.",
        "Consultas derivadas por tema: las que se repiten son el próximo flujo.",
        "Reclamos que volvieron a abrirse: señal de que la primera respuesta no resolvió.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "Qué no resuelve",
    },
    {
      tipo: "parrafo",
      texto:
        "No reemplaza a una persona en los casos que importan y no convierte una atención mala en buena. Lo que hace es sacar de encima las consultas repetitivas y asegurar que ninguna quede sin dueño, con el registro de qué pasó con cada una.",
    },
  ],
};

const ELEGIR_HERRAMIENTA: Articulo = {
  slug: "zapier-make-n8n-o-nodos-propios-como-elegir",
  titulo:
    "Zapier, Make, n8n o una herramienta con nodos propios: cómo elegir sin enamorarse de la herramienta",
  descripcion:
    "Cinco criterios para decidir con qué automatizar los procesos de una pyme: quién lo arma, dónde viven los datos, qué integraciones locales hacen falta, cuánto cuesta por corrida y qué pasa cuando algo falla.",
  resumen:
    "Cinco criterios para decidir con qué automatizar los procesos de una pyme: quién lo arma, dónde viven los datos, qué integraciones locales hacen falta, cuánto cuesta por corrida y qué pasa cuando algo falla.",
  publicado: "2026-12-27",
  actualizado: "2026-12-27",
  lectura: 5,
  bloques: [
    {
      tipo: "parrafo",
      texto:
        "La discusión sobre qué plataforma de automatización es mejor no tiene respuesta. La pregunta útil es otra: para este proceso, con esta gente y estos sistemas, ¿qué herramienta deja el trabajo hecho y mantenible?",
    },
    {
      tipo: "parrafo",
      texto:
        "Estas cinco preguntas ordenan la decisión mejor que cualquier comparación de features.",
    },
    {
      tipo: "subtitulo",
      texto: "1. ¿Quién lo arma y quién lo mantiene?",
    },
    {
      tipo: "parrafo",
      texto:
        "No es lo mismo si el flujo lo arma alguien técnico y lo mantiene el mismo equipo, que si lo arma un consultor y después tiene que tocarlo el dueño del negocio.",
    },
    {
      tipo: "lista",
      items: [
        "Si lo mantiene alguien técnico, un editor visual con lógica explícita y exportable alcanza y sobra.",
        "Si lo tiene que tocar gente de operaciones, importa mucho más la claridad del editor y el historial de corridas que la cantidad de integraciones.",
        "Si nadie lo va a mantener, cualquier herramienta sirve hasta que el proceso cambie. Y va a cambiar.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "2. ¿Dónde viven los datos?",
    },
    {
      tipo: "parrafo",
      texto:
        "Automatizar un proceso implica que los datos pasen por algún lado. Hay tres modelos:",
    },
    {
      tipo: "lista",
      items: [
        "**En la nube del proveedor**, con sus servidores y sus términos.",
        "**En la infraestructura propia**, con n8n autoalojado, por ejemplo.",
        "**En una base propia por proyecto**, donde el flujo guarda lo que necesita y las páginas leen de ahí.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        'Para una pyme que mueve pedidos, clientes y facturación, saber dónde queda esa información no es un detalle de compliance: es la diferencia entre poder responder "qué pasó con este pedido" y no poder.',
    },
    {
      tipo: "subtitulo",
      texto: "3. ¿Están las integraciones que el negocio usa de verdad?",
    },
    {
      tipo: "parrafo",
      texto:
        "Una herramienta puede tener mil integraciones y no tener la que necesitás. En Argentina y LatAm eso pasa seguido: Mercado Libre, Tiendanube, Mercado Pago, VTEX, ARCA, Xubio, Alegra, Envíopack, Zipnova, Correo Argentino.",
    },
    {
      tipo: "parrafo",
      texto:
        "Antes de elegir, hacer la lista de los cinco sistemas que el proceso toca y verificar uno por uno si están soportados, con qué operaciones y con qué permisos. Si falta uno, la pregunta siguiente es si hay una API propia para resolverlo con un paso HTTP.",
    },
    {
      tipo: "subtitulo",
      texto: "4. ¿Cómo cobra?",
    },
    {
      tipo: "parrafo",
      texto:
        "Los modelos de precio cambian y conviene mirarlos en la web de cada proveedor el día de la decisión. Lo que no cambia es la forma de compararlos:",
    },
    {
      tipo: "lista",
      items: [
        "**Por tarea o ejecución:** escala con el volumen. Un proceso que corre cada cinco minutos puede costar mucho más de lo que parece.",
        "**Por usuario:** escala con el equipo.",
        "**Por suscripción plana:** predecible, con techo de uso.",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "La cuenta que importa no es el precio del plan, es el costo mensual estimado al volumen real de corridas, incluyendo los reintentos y las corridas fallidas.",
    },
    {
      tipo: "subtitulo",
      texto: "5. ¿Qué pasa cuando algo falla?",
    },
    {
      tipo: "parrafo",
      texto:
        "Es la pregunta que separa una herramienta de un juguete. Cuando un paso falla:",
    },
    {
      tipo: "lista",
      items: [
        "¿El flujo se frena o sigue?",
        "¿Queda registrado qué datos entraron y qué devolvió cada paso?",
        "¿Alguien se entera, o el flujo falla en silencio durante tres semanas?",
        "¿Se puede volver a correr una corrida puntual?",
      ],
    },
    {
      tipo: "parrafo",
      texto:
        "Un flujo que no deja registro no es auditable, y un flujo que no es auditable no se puede mejorar.",
    },
    {
      tipo: "subtitulo",
      texto: "Cuatro escenarios concretos",
    },
    {
      tipo: "lista",
      items: [
        "**Una pyme que vende en dos canales y quiere sincronizar stock.** Necesita integraciones locales y un historial claro. La cantidad de apps globales importa poco.",
        "**Un equipo técnico que ya tiene un agente de IA.** Necesita que el agente pueda ejecutar procesos y leer resultados, con una API y permisos acotados.",
        "**Un negocio que quiere automatizar su propio correo y su planilla.** Cualquier herramienta con Gmail y Sheets alcanza; la decisión pasa por precio y por quién lo mantiene.",
        "**Una empresa con procesos que tocan dinero.** Necesita aprobación humana en el medio, política de errores por paso y registro completo. Sin eso, no hay herramienta que alcance.",
      ],
    },
    {
      tipo: "subtitulo",
      texto: "La regla que evita el arrepentimiento",
    },
    {
      tipo: "parrafo",
      texto:
        "Elegir por el proceso, no por la herramienta. Escribir el proceso (disparador, pasos, datos, qué pasa si falla), probarlo en el escenario más feo y recién entonces elegir con qué se implementa.",
    },
    {
      tipo: "parrafo",
      texto:
        "Si el proceso no está escrito, la herramienta solo va a automatizar la confusión más rápido.",
    },
  ],
};

export const ARTICULOS: readonly Articulo[] = [
  STOCK_COMPARTIDO,
  CONCILIAR_PAGOS,
  FACTURAR_ARCA,
  ETIQUETAS_ENVIOS,
  WHATSAPP_DERIVAR,
  ELEGIR_HERRAMIENTA,
  AUTOMATIZAR_PRIMERO,
  MCP_EN_PRACTICA,
];

export function getArticulo(slug: string): Articulo | undefined {
  return ARTICULOS.find((articulo) => articulo.slug === slug);
}

export function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
