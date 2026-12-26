/**
 * Catálogo de plantillas nuestras: curado en el repo, no hay contenido de
 * usuarios. Cada entrada es un archivo del formato de plantilla, así que la
 * misma cosa que se ve en la página pública se puede importar.
 */
import gastosTelegram from "@/lib/demo/gastos-telegram.json";
import horasTelegram from "@/lib/demo/horas-telegram.json";
import listaCompras from "@/lib/demo/lista-compras-telegram.json";

import { contarPasos, exportarPlantilla, type Plantilla } from "./formato";

const GASTOS = exportarPlantilla(
  {
    nombre: "Gastos por Telegram",
    descripcion:
      "Bot de Telegram que anota gastos escritos en lenguaje natural, los guarda en una base propia del proyecto y contesta totales por período, moneda y categoría. Avisa cuando pasás un presupuesto mensual y deja borrar o corregir un gasto desde el chat.",
    nodos: gastosTelegram.nodes,
    edges: gastosTelegram.edges,
  },
  {
    id: "gastos-por-telegram",
    categoria: "Finanzas",
    requisitos: [
      "Telegram: el token del bot (se carga como conexión, el webhook se registra solo).",
      "Gemini: la clave del proyecto, para entender el mensaje.",
      "Una empresa en la app: los gastos se guardan en colecciones propias del proyecto.",
    ],
    queHace: [
      "Anota un gasto escrito como lo dirías: «gasté 12 lucas en el super», «ayer pagué 8 mil de taxi».",
      "La fecha del gasto es la que decís (ayer, el lunes, el 20 de diciembre, la semana pasada), distinta de la fecha en que lo cargás.",
      "Contesta cuánto gastaste por día, semana, mes, año, últimos N días o un rango, y lo compara con el período anterior.",
      "Separa monedas (pesos, dólares) y filtra por categoría, sin convertir.",
      "Avisa cuando un gasto cruza el presupuesto mensual que le pediste, general o por categoría.",
      "Borra o corrige un gasto desde el chat; si hay varios candidatos, pregunta cuál citando la fecha del gasto y la hora en que lo cargaste.",
    ],
  }
);

const COMPRAS = exportarPlantilla(
  {
    nombre: "Lista de compras por Telegram",
    descripcion:
      "Bot de Telegram que anota lo que falta comprar, saca lo que ya compraste y te contesta la lista cuando la pedís. Cada producto es una fila: si lo agregás dos veces, se actualiza la cantidad.",
    nodos: listaCompras.nodes,
    edges: listaCompras.edges,
  },
  {
    id: "lista-de-compras",
    categoria: "Compras",
    requisitos: [
      "Telegram: el token del bot (se carga como conexión, el webhook se registra solo).",
      "DeepSeek: la clave del proveedor configurada en el proyecto, para entender el mensaje.",
      "Una empresa en la app: la lista se guarda en una colección propia del proyecto.",
    ],
    queHace: [
      "Agrega productos escribiéndole al bot: «agregá leche», «dos panes», «detergente líquido».",
      "Saca lo que ya compraste: «ya compré el pan», «sacá la leche».",
      "Contesta la lista completa cuando la pedís: «qué tengo que comprar».",
      "El mismo producto no se duplica: si lo agregás otra vez, actualiza la cantidad.",
    ],
  }
);

const HORAS = exportarPlantilla(
  {
    nombre: "Horas por proyecto por Telegram",
    descripcion:
      "Bot de Telegram para quien factura por hora: arrancás y cortás sesiones de trabajo por chat y el bot suma las horas por proyecto y por período, sin planillas.",
    nodos: horasTelegram.nodes,
    edges: horasTelegram.edges,
  },
  {
    id: "horas-por-proyecto",
    categoria: "Trabajo",
    requisitos: [
      "Telegram: el token del bot (se carga como conexión, el webhook se registra solo).",
      "DeepSeek: la clave del proveedor configurada en el proyecto, para entender el mensaje.",
      "Una empresa en la app: las sesiones se guardan en una colección propia del proyecto.",
    ],
    queHace: [
      "Abre una sesión cuando escribís «arranco con Acme».",
      "La cierra cuando escribís «paro con Acme» y te dice cuánto duró.",
      "Suma las horas por proyecto en el período que preguntes: hoy, esta semana, la semana pasada, este mes o un rango.",
      "Si dejaste una sesión abierta, la cuenta hasta ahora en las consultas.",
      "Si pedís cortar un proyecto que no tiene sesión abierta, te lo dice en vez de inventar horas.",
    ],
  }
);

export const CATALOGO: Plantilla[] = [GASTOS, COMPRAS, HORAS];

export function getPlantilla(id: string): Plantilla | undefined {
  return CATALOGO.find((p) => p.id === id);
}

export type ResumenPlantilla = {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: string;
  requisitos: string[];
  pasos: number;
};

export function resumen(plantilla: Plantilla): ResumenPlantilla {
  return {
    id: plantilla.id,
    nombre: plantilla.nombre,
    descripcion: plantilla.descripcion,
    categoria: plantilla.categoria,
    requisitos: plantilla.requisitos,
    pasos: contarPasos(plantilla),
  };
}
