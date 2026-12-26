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

export const ARTICULOS: readonly Articulo[] = [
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
