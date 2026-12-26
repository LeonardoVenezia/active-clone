/**
 * Catálogo de plantillas nuestras: curado en el repo, no hay contenido de
 * usuarios. Cada entrada es un archivo del formato de plantilla, así que la
 * misma cosa que se ve en la página pública se puede importar.
 */
import gastosTelegram from "@/lib/demo/gastos-telegram.json";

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

export const CATALOGO: Plantilla[] = [GASTOS];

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
