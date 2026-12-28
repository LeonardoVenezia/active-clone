/**
 * Guarda del plan: ningún camino puede crear una corrida sin pasar por el
 * control del plan de la empresa.
 *
 * Nació de un hueco real: el disparador por webhook creaba la ejecución sin
 * mirar el plan, así que un flujo publicado corría sin tope en el plan gratis.
 * El test recorre el código en vez de confiar en acordarse, y falla si aparece
 * un camino nuevo de corrida que no esté enganchado a `withRunSlot` o a
 * `canRunWorkflow`.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

const RAIZ = process.cwd();
const CARPETAS = ["app", "lib"];
const CREA_CORRIDA = /\.insert\(workflowExecutions\)/;

function archivosFuente(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      salida.push(...archivosFuente(ruta));
      continue;
    }
    if (entrada.name.endsWith(".ts") || entrada.name.endsWith(".tsx")) {
      salida.push(ruta);
    }
  }
  return salida;
}

function archivosQueCreanCorridas(): string[] {
  const encontrados: string[] = [];
  for (const carpeta of CARPETAS) {
    for (const archivo of archivosFuente(join(RAIZ, carpeta))) {
      const texto = readFileSync(archivo, "utf8");
      if (CREA_CORRIDA.test(texto)) {
        encontrados.push(relative(RAIZ, archivo));
      }
    }
  }
  return encontrados.sort();
}

test("todo camino que crea una corrida pasa por el control del plan", () => {
  const archivos = archivosQueCreanCorridas();
  assert.ok(
    archivos.length >= 4,
    `esperaba al menos 4 caminos de corrida, encontré ${archivos.length}: ${archivos.join(", ")}`
  );

  const sinControl: string[] = [];
  for (const archivo of archivos) {
    const texto = readFileSync(join(RAIZ, archivo), "utf8");
    const controla =
      texto.includes("withRunSlot(") || texto.includes("canRunWorkflow(");
    if (!controla) {
      sinControl.push(archivo);
    }
  }

  assert.deepEqual(
    sinControl,
    [],
    `estos caminos crean corridas sin control de plan: ${sinControl.join(", ")}`
  );
});

test("el webhook reserva el lugar del plan en la misma transacción que la corrida", () => {
  const webhook = readFileSync(
    join(RAIZ, "app/api/workflows/[workflowId]/webhook/route.ts"),
    "utf8"
  );
  const posicionControl = webhook.indexOf("withRunSlot(workflowId");
  const posicionAlta = webhook.indexOf(".insert(workflowExecutions)");
  assert.ok(posicionControl >= 0, "el webhook no usa withRunSlot");
  assert.ok(posicionAlta >= 0, "el webhook no crea la ejecución");
  assert.ok(
    posicionControl < posicionAlta,
    "el webhook crea la ejecución antes de reservar el lugar del plan"
  );
  assert.ok(
    webhook.includes("status: 409"),
    "el webhook no devuelve 409 cuando el plan no deja correr"
  );
});
