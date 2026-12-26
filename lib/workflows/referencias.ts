/**
 * Referencias entre pasos dentro de una configuración: `{{@idDelPaso:Etiqueta.campo}}`
 * (formato actual) y `{{$idDelPaso.campo}}` (formato viejo). Cuando una plantilla
 * se importa con ids nuevos hay que reescribirlas o el flujo nace roto.
 */

const ACTUAL = /\{\{@([A-Za-z0-9_-]+)(?=[:}])/g;
const VIEJO = /\{\{\$([A-Za-z0-9_-]+)(?=[.}])/g;

function reescribirTexto(texto: string, ids: Map<string, string>): string {
  return texto
    .replace(ACTUAL, (match, id: string) => (ids.has(id) ? `{{@${ids.get(id)}` : match))
    .replace(VIEJO, (match, id: string) => (ids.has(id) ? `{{$${ids.get(id)}` : match));
}

/** Recorre un valor (objeto, lista, texto) y reescribe las referencias a ids mapeados. */
export function reescribirReferencias<T>(valor: T, ids: Map<string, string>): T {
  if (typeof valor === "string") {
    return reescribirTexto(valor, ids) as T;
  }
  if (Array.isArray(valor)) {
    return valor.map((item) => reescribirReferencias(item, ids)) as T;
  }
  if (valor && typeof valor === "object") {
    const salida: Record<string, unknown> = {};
    for (const [clave, contenido] of Object.entries(valor as Record<string, unknown>)) {
      salida[clave] = reescribirReferencias(contenido, ids);
    }
    return salida as T;
  }
  return valor;
}

/** Ids de paso referenciados en un texto. */
export function idsReferenciados(texto: string): string[] {
  const ids = new Set<string>();
  for (const m of texto.matchAll(ACTUAL)) ids.add(m[1]);
  for (const m of texto.matchAll(VIEJO)) ids.add(m[1]);
  return [...ids];
}
