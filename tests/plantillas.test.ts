// Plantillas: exportar un workflow, validar el archivo e importarlo de vuelta.
// Sin base de datos: sólo el formato y la validación.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { idsReferenciados } from "../lib/workflows/referencias.ts";
import {
  contarPasos,
  exportarPlantilla,
  FORMATO_PLANTILLA,
  plantillaAWorkflow,
  validarPlantilla,
  VERSION_PLANTILLA,
} from "../lib/plantillas/formato.ts";

type Fixture = { title: string; nodes: unknown[]; edges: unknown[] };

const fixture = JSON.parse(
  readFileSync(new URL("../lib/demo/gastos-telegram.json", import.meta.url), "utf8")
) as Fixture;

const exportada = () =>
  exportarPlantilla(
    {
      nombre: fixture.title,
      descripcion: "Demo de gastos",
      nodos: fixture.nodes,
      edges: fixture.edges,
    },
    { id: "gastos-por-telegram", categoria: "Finanzas", requisitos: ["Telegram"] }
  );

test("el archivo exportado declara formato y versión", () => {
  const p = exportada();
  assert.equal(p.formato, FORMATO_PLANTILLA);
  assert.equal(p.version, VERSION_PLANTILLA);
  assert.equal(p.id, "gastos-por-telegram");
  assert.equal(p.nombre, fixture.title);
  assert.equal(contarPasos(p), fixture.nodes.length - 1);
});

test("la plantilla no trae conexiones ni estado de ejecución", () => {
  const conConexion = JSON.parse(JSON.stringify(fixture.nodes)) as Array<{
    data: { config: Record<string, unknown>; status?: string };
  }>;
  conConexion[0].data.config.integrationId = "conexion-de-prueba";
  const p = exportarPlantilla(
    { nombre: "x", nodos: conConexion, edges: fixture.edges },
    { id: "x" }
  );
  assert.equal("integrationId" in p.nodos[0].data.config, false);
  for (const nodo of p.nodos) {
    assert.equal("integrationId" in nodo.data.config, false);
    assert.equal(nodo.data.status, "idle");
  }
});

test("el archivo exportado se valida y vuelve equivalente", () => {
  const p = exportada();
  const validacion = validarPlantilla(JSON.parse(JSON.stringify(p)));
  assert.equal(validacion.ok, true);
  if (!validacion.ok) return;

  const { nodos, edges } = plantillaAWorkflow(validacion.plantilla);
  assert.deepEqual(
    nodos.map((n) => ({ id: n.id, type: n.type, data: n.data })),
    p.nodos.map((n) => ({ id: n.id, type: n.type, data: n.data }))
  );
  assert.deepEqual(edges, p.edges);
  // Los ids se conservan: las configuraciones se referencian entre sí por id.
  assert.deepEqual(
    nodos.map((n) => n.id),
    p.nodos.map((n) => n.id)
  );
});

test("rechaza un archivo de otra cosa", () => {
  const r = validarPlantilla({ hola: "mundo" });
  assert.equal(r.ok, false);
});

test("rechaza una versión que no lee", () => {
  const p = { ...exportada(), version: 99 };
  const r = validarPlantilla(p);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /versión 99/);
});

test("rechaza una plantilla con conexiones guardadas", () => {
  const p = JSON.parse(JSON.stringify(exportada())) as ReturnType<typeof exportada>;
  p.nodos[0].data.config.integrationId = "conexion-de-prueba";
  const r = validarPlantilla(p);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /conexión guardada/);
});

test("rechaza un paso que no existe en las conexiones", () => {
  const p = JSON.parse(JSON.stringify(exportada())) as ReturnType<typeof exportada>;
  p.edges[0].target = "paso-que-no-existe";
  const r = validarPlantilla(p);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /no existe/);
});

test("rechaza una plantilla sin disparador o con dos", () => {
  const sinDisparador = JSON.parse(JSON.stringify(exportada())) as ReturnType<typeof exportada>;
  sinDisparador.nodos = sinDisparador.nodos.filter((n) => n.type !== "trigger");
  const r1 = validarPlantilla(sinDisparador);
  assert.equal(r1.ok, false);

  const dos = JSON.parse(JSON.stringify(exportada())) as ReturnType<typeof exportada>;
  dos.nodos.push({ ...dos.nodos[0], id: "otro-disparador" });
  const r2 = validarPlantilla(dos);
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.match(r2.error, /exactamente un disparador/);
});

test("rechaza un paso sin acción", () => {
  const p = JSON.parse(JSON.stringify(exportada())) as ReturnType<typeof exportada>;
  const accion = p.nodos.find((n) => n.type === "action");
  assert.ok(accion);
  delete (accion.data.config as Record<string, unknown>).actionType;
  const r = validarPlantilla(p);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /qué acción ejecuta/);
});

// --- Referencias entre pasos al importar una plantilla de usuario ---

test("reescribe las referencias a ids nuevos (formato actual y viejo)", async () => {
  const { reescribirReferencias } = await import("../lib/workflows/referencias.ts");
  const ids = new Map([
    ["trigger-1", "abc"],
    ["ia", "def"],
  ]);
  const config = {
    chatId: "{{@trigger-1:Mensaje de Telegram.chatId}}",
    texto: "{{@ia:Entender el mensaje.object.monto}} y {{$ia.object.detalle}}",
    otro: "{{@no-existe:Etiqueta.campo}}",
    lista: ["{{@trigger-1:Mensaje de Telegram.text}}"],
    numero: 7,
    vacio: null,
  };
  const salida = reescribirReferencias(config, ids);
  assert.equal(salida.chatId, "{{@abc:Mensaje de Telegram.chatId}}");
  assert.equal(salida.texto, "{{@def:Entender el mensaje.object.monto}} y {{$def.object.detalle}}");
  assert.equal(salida.otro, "{{@no-existe:Etiqueta.campo}}");
  assert.deepEqual(salida.lista, ["{{@abc:Mensaje de Telegram.text}}"]);
  assert.equal(salida.numero, 7);
  assert.equal(salida.vacio, null);
});

test("una plantilla con referencias sigue apuntando a sus pasos después de importar", () => {
  // Simula lo que hace el import de plantillas de usuarios: ids nuevos + referencias reescritas.
  const p = exportada();
  const ids = new Map(p.nodos.map((n, i) => [n.id, `nuevo-${i}`]));
  const referenciados = p.nodos.flatMap((n) => idsReferenciados(JSON.stringify(n.data.config)));
  assert.ok(referenciados.length > 0, "el caso de gastos referencia otros pasos");
  for (const id of referenciados) {
    assert.ok(p.nodos.some((n) => n.id === id), `la referencia ${id} apunta a un paso de la plantilla`);
  }
});
