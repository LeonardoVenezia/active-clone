/**
 * Contrato de los pasos propios del proyecto (el pack ecommerce): qué reciben
 * y, sobre todo, qué devuelven.
 *
 * Es una sola tabla para dos consumidores:
 *  - el catálogo que ve un agente (`pasos_catalogo`), que sin esto adivinaba
 *    los campos y armaba condiciones que nunca se cumplían;
 *  - el validador (`lib/flow-validator.ts`), que rechaza una referencia a un
 *    campo que el paso no devuelve.
 *
 * Módulo puro: no toca la base, ni el motor, ni el editor. Si un paso cambia
 * lo que devuelve, se cambia acá y los dos lados quedan alineados.
 */

export type TipoSalida =
  | "texto"
  | "numero"
  | "booleano"
  | "lista"
  | "objeto"
  | "cualquiera";

export type CampoSalida = {
  nombre: string;
  tipo: TipoSalida;
  detalle: string;
};

export type EntradaPaso = {
  nombre: string;
  tipo: TipoSalida;
  obligatorio: boolean;
  detalle: string;
};

export type ContratoPasoProyecto = {
  actionType: string;
  detalle: string;
  entradas: EntradaPaso[];
  campos: CampoSalida[];
  /** Campos anidados conocidos, para el texto del catálogo (el validador sólo mira el primero). */
  anidados?: Record<string, string[]>;
};

/** Salidas que todos los pasos del pack comparten. */
const COMUNES: CampoSalida[] = [
  {
    nombre: "success",
    tipo: "booleano",
    detalle: "Si el paso pudo hacer su trabajo.",
  },
  {
    nombre: "vista",
    tipo: "lista",
    detalle: "Las filas ya armadas para mostrar o guardar (una por caso).",
  },
  {
    nombre: "advertencias",
    tipo: "lista",
    detalle:
      "Qué quedó incompleto o fuera de alcance; si hay algo, el resultado no es completo.",
  },
  {
    nombre: "reporte",
    tipo: "objeto",
    detalle: "Dónde quedó guardado el reporte: { collection, key }.",
  },
];

export const PASOS_PROYECTO: ContratoPasoProyecto[] = [
  {
    actionType: "Conciliar Pagos",
    detalle:
      "Paso del proyecto que concilia ventas contra pagos por referencia.",
    entradas: [
      {
        nombre: "ventas",
        tipo: "cualquiera",
        obligatorio: true,
        detalle:
          "Lista de ventas (o una referencia a una lista, por ejemplo {{@v:Ventas.orders}}).",
      },
      {
        nombre: "pagos",
        tipo: "cualquiera",
        obligatorio: true,
        detalle:
          "Lista de pagos (o una referencia, por ejemplo {{@p:Pagos.payments}}).",
      },
      {
        nombre: "canalVentas",
        tipo: "texto",
        obligatorio: false,
        detalle:
          'De dónde vienen las ventas: "ml", "tn" o "generico". Por defecto "generico".',
      },
      {
        nombre: "tolerancia",
        tipo: "numero",
        obligatorio: false,
        detalle:
          "Diferencia de monto que se acepta como conciliada. Por defecto 1.",
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle:
          'Colección donde se guarda el reporte. Por defecto "reporte_conciliacion".',
      },
    ],
    campos: [
      {
        nombre: "filas",
        tipo: "lista",
        detalle: "Una fila por referencia, con el estado de la conciliación.",
      },
      {
        nombre: "resumen",
        tipo: "objeto",
        detalle:
          "Los totales: ventas, pagos, conciliados, diferencias, ventasSinCobro, cobrosSinVenta, pagosNoAcreditados, ambiguos, sinDatosMonto.",
      },
      ...COMUNES,
    ],
    anidados: {
      resumen: [
        "ventas",
        "pagos",
        "conciliados",
        "diferencias",
        "ventasSinCobro",
        "cobrosSinVenta",
        "pagosNoAcreditados",
        "ambiguos",
        "sinDatosMonto",
      ],
    },
  },
  {
    actionType: "Comparar Stock",
    detalle:
      "Paso del proyecto que compara el stock de Mercado Libre contra los productos de Tiendanube.",
    entradas: [
      {
        nombre: "mlItems",
        tipo: "cualquiera",
        obligatorio: true,
        detalle:
          "Lista de ítems de Mercado Libre (o una referencia a la lista).",
      },
      {
        nombre: "tnProducts",
        tipo: "cualquiera",
        obligatorio: true,
        detalle:
          "Lista de productos de Tiendanube (o una referencia a la lista).",
      },
      {
        nombre: "equivalenciasCollection",
        tipo: "texto",
        obligatorio: false,
        detalle:
          'Colección con las equivalencias de SKU. Por defecto "equivalencias_sku".',
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección del reporte. Por defecto "reporte_stock".',
      },
    ],
    campos: [
      {
        nombre: "filas",
        tipo: "lista",
        detalle: "Una fila por SKU comparado.",
      },
      {
        nombre: "resumen",
        tipo: "objeto",
        detalle:
          "Cuántos casos hay de cada estado: ok, diferente, sin_sku_ml, ml_sku_duplicado, tn_sku_duplicado, equivalencia_ambigua, equivalencia_sin_destino, solo_en_ml, solo_en_tn, stock_incompleto, y si alguna lista vino vacía (mlVacio, tnVacio).",
      },
      {
        nombre: "equivalenciasTruncadas",
        tipo: "booleano",
        detalle:
          "Si se cortaron equivalencias por el tope de la plataforma: la comparación es parcial.",
      },
      ...COMUNES,
    ],
    anidados: {
      resumen: [
        "ok",
        "diferente",
        "sin_sku_ml",
        "ml_sku_duplicado",
        "tn_sku_duplicado",
        "equivalencia_ambigua",
        "equivalencia_sin_destino",
        "solo_en_ml",
        "solo_en_tn",
        "stock_incompleto",
        "mlVacio",
        "tnVacio",
      ],
    },
  },
  {
    actionType: "Revisar Envíos",
    detalle:
      "Paso del proyecto que marca los envíos pendientes o trabados y arma las alertas nuevas.",
    entradas: [
      {
        nombre: "envios",
        tipo: "cualquiera",
        obligatorio: true,
        detalle: "Lista de envíos (o una referencia a la lista).",
      },
      {
        nombre: "estadosAlerta",
        tipo: "texto",
        obligatorio: false,
        detalle: "Estados que se consideran alerta, separados por coma.",
      },
      {
        nombre: "umbralDias",
        tipo: "numero",
        obligatorio: false,
        detalle: "Días sin movimiento a partir de los cuales se avisa.",
      },
      {
        nombre: "marcasCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección de marcas internas. Por defecto "avisos_envios".',
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección del reporte. Por defecto "reporte_envios".',
      },
    ],
    campos: [
      {
        nombre: "enviosRevisados",
        tipo: "numero",
        detalle: "Cuántos envíos se revisaron.",
      },
      {
        nombre: "alertasNuevas",
        tipo: "numero",
        detalle: "Cuántas alertas son nuevas en esta corrida.",
      },
      {
        nombre: "yaAvisadas",
        tipo: "numero",
        detalle: "Cuántas ya estaban marcadas de antes.",
      },
      ...COMUNES,
    ],
  },
  {
    actionType: "Alertas de Stock",
    detalle:
      "Paso del proyecto que arma las alertas de stock bajo contra un umbral.",
    entradas: [
      {
        nombre: "productos",
        tipo: "cualquiera",
        obligatorio: true,
        detalle: "Lista de productos (o una referencia a la lista).",
      },
      {
        nombre: "umbral",
        tipo: "numero",
        obligatorio: false,
        detalle: "Stock por debajo del cual se alerta. Por defecto 5.",
      },
      {
        nombre: "marcasCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección de marcas internas. Por defecto "alertas_stock".',
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección del reporte. Por defecto "reporte_stock".',
      },
    ],
    campos: [
      {
        nombre: "productosRevisados",
        tipo: "numero",
        detalle: "Cuántos productos se revisaron.",
      },
      {
        nombre: "alertasNuevas",
        tipo: "numero",
        detalle: "Cuántas alertas son nuevas en esta corrida.",
      },
      {
        nombre: "yaDetectadas",
        tipo: "numero",
        detalle: "Cuántas ya estaban marcadas de antes.",
      },
      ...COMUNES,
    ],
  },
  {
    actionType: "Preparar Avisos",
    detalle:
      "Paso del proyecto que prepara los borradores de avisos de postcompra.",
    entradas: [
      {
        nombre: "eventos",
        tipo: "cualquiera",
        obligatorio: true,
        detalle: "Lista de eventos de pedido (o una referencia a la lista).",
      },
      {
        nombre: "eventosHabilitados",
        tipo: "texto",
        obligatorio: false,
        detalle:
          "Qué eventos generan aviso, separados por coma (pago, despacho, entrega).",
      },
      {
        nombre: "marcasCollection",
        tipo: "texto",
        obligatorio: false,
        detalle:
          'Colección de marcas internas. Por defecto "avisos_postcompra".',
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección del reporte. Por defecto "reporte_avisos".',
      },
    ],
    campos: [
      {
        nombre: "eventosRecibidos",
        tipo: "numero",
        detalle: "Cuántos eventos se recibieron.",
      },
      {
        nombre: "avisosNuevos",
        tipo: "numero",
        detalle: "Cuántos avisos se prepararon en esta corrida.",
      },
      {
        nombre: "yaPreparados",
        tipo: "numero",
        detalle: "Cuántos ya estaban preparados de antes.",
      },
      {
        nombre: "omitidos",
        tipo: "lista",
        detalle: "Los eventos que no generaron aviso y por qué.",
      },
      ...COMUNES,
    ],
  },
  {
    actionType: "Preparar Respuestas",
    detalle:
      "Paso del proyecto que prepara borradores de respuesta a consultas de clientes.",
    entradas: [
      {
        nombre: "consultas",
        tipo: "cualquiera",
        obligatorio: true,
        detalle: "Lista de consultas (o una referencia a la lista).",
      },
      {
        nombre: "contextoPedidos",
        tipo: "cualquiera",
        obligatorio: false,
        detalle:
          "Pedidos para responder con datos reales; sin esto, lo que no se sabe se deriva a una persona.",
      },
      {
        nombre: "marcasCollection",
        tipo: "texto",
        obligatorio: false,
        detalle:
          'Colección de marcas internas. Por defecto "respuestas_soporte".',
      },
      {
        nombre: "reporteCollection",
        tipo: "texto",
        obligatorio: false,
        detalle: 'Colección del reporte. Por defecto "reporte_soporte".',
      },
    ],
    campos: [
      {
        nombre: "consultasRecibidas",
        tipo: "numero",
        detalle: "Cuántas consultas se recibieron.",
      },
      {
        nombre: "borradoresNuevos",
        tipo: "numero",
        detalle: "Cuántos borradores se prepararon en esta corrida.",
      },
      {
        nombre: "yaPreparadas",
        tipo: "numero",
        detalle: "Cuántas ya estaban preparadas de antes.",
      },
      {
        nombre: "derivadas",
        tipo: "numero",
        detalle: "Cuántas se derivaron a una persona por falta de dato.",
      },
      ...COMUNES,
    ],
  },
];

const POR_TIPO = new Map(PASOS_PROYECTO.map((p) => [p.actionType, p]));

/** El contrato de un paso del proyecto, si es uno. */
export function contratoDePaso(
  actionType: string
): ContratoPasoProyecto | undefined {
  return POR_TIPO.get(actionType);
}

/** Campos de primer nivel que devuelve el paso (lo que valida el validador). */
export function camposDePaso(actionType: string): string[] | undefined {
  return POR_TIPO.get(actionType)?.campos.map((c) => c.nombre);
}

/** Campos del paso que son listas: escribirlos como valor único es un error. */
export function listasDePaso(actionType: string): string[] {
  return (POR_TIPO.get(actionType)?.campos ?? [])
    .filter((c) => c.tipo === "lista")
    .map((c) => c.nombre);
}

/** Texto de "qué devuelve" para el catálogo. */
export function devolucionEnTexto(contrato: ContratoPasoProyecto): string {
  const campos = contrato.campos.map(
    (c) => `${c.nombre} (${c.tipo}): ${c.detalle}`
  );
  const anidados = contrato.anidados
    ? Object.entries(contrato.anidados).map(
        ([campo, sub]) => `${campo}: ${sub.join(", ")}`
      )
    : [];
  return `${campos.join("; ")}.${anidados.length ? ` Campos adentro: ${anidados.join("; ")}.` : ""}`;
}
