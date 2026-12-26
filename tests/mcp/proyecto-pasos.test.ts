// Pasos del proyecto: contrato de salida (qué devuelven) y nombres de campo
// que la herramienta y el paso Datos comparten.

import assert from "node:assert/strict";
import test from "node:test";
import { memoryRepo } from "../../lib/datos/core";
import {
  type FlowEdge,
  type FlowNode,
  validateFlow,
} from "../../lib/flow-validator";
import { catalogoEnTexto, validarPasos } from "../../lib/mcp/steps";
import { findTool, type McpContext } from "../../lib/mcp/tools";
import { listasDePaso } from "../../lib/steps/contrato";
import { fakeWorkflows, WORKFLOW_ID } from "../render/fixture";

const nodo = (
  id: string,
  actionType: string,
  config: Record<string, unknown> = {}
): FlowNode => ({
  id,
  data: { label: id, config: { actionType, ...config } },
});
const arista = (source: string, target: string): FlowEdge => ({
  source,
  target,
});

const ctx = (overrides: Partial<McpContext> = {}): McpContext => ({
  organizacionId: "org-1",
  usuarioId: "user-1",
  repo: memoryRepo(),
  workflows: fakeWorkflows(),
  datosHabilitado: true,
  ...overrides,
});

const call = async (name: string, args: Record<string, unknown>, c = ctx()) => {
  const tool = findTool(name);
  assert.ok(tool, `falta la herramienta ${name}`);
  return await tool.handler(args, c);
};

test("una referencia a un campo que Conciliar Pagos no devuelve se rechaza con la lista de los que sí", () => {
  const nodos = [
    nodo("c", "Conciliar Pagos", { ventas: "[]", pagos: "[]" }),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "{{@c:Conciliar.inventado}}",
    }),
  ];
  const errores = validateFlow(nodos, [arista("c", "r")]);
  const problema = errores.find((e) => e.includes("inventado"));
  assert.ok(problema, errores.join(" | "));
  assert.match(problema, /Conciliar Pagos only outputs: .*resumen/);
});

test("una referencia a un campo real del paso, también anidado, se acepta", () => {
  const nodos = [
    nodo("c", "Conciliar Pagos", { ventas: "[]", pagos: "[]" }),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "conciliados {{@c:Conciliar.resumen.conciliados}}",
    }),
  ];
  const errores = validateFlow(nodos, [arista("c", "r")]);
  assert.deepEqual(
    errores.filter((e) => e.includes("resumen")),
    []
  );
});

test("la vista de un paso del proyecto es una lista: escribirla como valor único se rechaza", () => {
  const nodos = [
    nodo("c", "Conciliar Pagos", { ventas: "[]", pagos: "[]" }),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "{{@c:Conciliar.vista}}",
    }),
  ];
  const errores = validateFlow(nodos, [arista("c", "r")]);
  assert.equal(errores.filter((e) => e.includes("raw list field")).length, 1);
  assert.ok(listasDePaso("Conciliar Pagos").includes("vista"));
});

test("el catalogo publica que devuelve cada paso del proyecto", () => {
  const texto = catalogoEnTexto();
  assert.match(texto, /Conciliar Pagos/);
  assert.match(texto, /resumen \(objeto\): Los totales/);
  assert.match(texto, /vista \(lista\)/);
  assert.match(texto, /equivalenciasTruncadas \(booleano\)/);
});

test("un paso del proyecto sin su entrada obligatoria se rechaza nombrandola", () => {
  const result = validarPasos([
    {
      id: "c",
      data: { config: { actionType: "Conciliar Pagos", ventas: "[]" } },
    },
  ]);
  assert.equal(result.errores.length, 1);
  assert.match(result.errores[0] ?? "", /"pagos"/);
});

test("datos_listar devuelve el listado con los dos nombres: registros y records", async () => {
  const c = ctx();
  await call(
    "datos_guardar",
    { coleccion: "productos", clave: "SKU-1", valor: { sku: "SKU-1" } },
    c
  );
  const result = await call("datos_listar", { coleccion: "productos" }, c);
  const registros = result.contenido.registros as {
    clave: string;
    valor: unknown;
  }[];
  const records = result.contenido.records as { key: string; value: unknown }[];
  assert.equal(registros[0]?.clave, "SKU-1");
  assert.equal(records[0]?.key, "SKU-1");
  assert.deepEqual(registros[0]?.valor, records[0]?.value);
});

test("datos_obtener devuelve valor y tambien record.value", async () => {
  const c = ctx();
  await call(
    "datos_guardar",
    {
      coleccion: "productos",
      clave: "SKU-2",
      valor: { sku: "SKU-2", stock: 3 },
    },
    c
  );
  const result = await call(
    "datos_obtener",
    { coleccion: "productos", clave: "SKU-2" },
    c
  );
  assert.deepEqual(result.contenido.valor, { sku: "SKU-2", stock: 3 });
  const record = result.contenido.record as { key: string; value: unknown };
  assert.equal(record.key, "SKU-2");
  assert.deepEqual(record.value, { sku: "SKU-2", stock: 3 });
});

test("una referencia copiada de datos_listar se valida igual que la del paso Datos", async () => {
  // El agente copia el campo tal como lo devuelve la herramienta: la regla de
  // listas del validador tiene que reconocer "records" como lista también.
  const nodos = [
    nodo("d", "Datos", { operation: "list", collection: "productos" }),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "{{@d:Listar.records}}",
    }),
  ];
  const errores = validateFlow(nodos, [arista("d", "r")], {}, undefined, {
    actionListFields: { Datos: ["records", "registros"] },
  });
  assert.equal(errores.filter((e) => e.includes("raw list field")).length, 1);
});

void WORKFLOW_ID;
