// El Bucle sobre una lista de una integración: qué acepta el validador y qué
// rechaza, y cómo se llama el campo de la lista (source, no items).

import assert from "node:assert/strict";
import test from "node:test";
import {
  type FlowEdge,
  type FlowNode,
  validateFlow,
} from "../../lib/flow-validator";
import { validarPasos } from "../../lib/mcp/steps";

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

const buscarPagos = nodo("m", "mercadopago/search-payments", {
  status: "approved",
});

test("un Bucle sobre la lista de pagos de Mercado Pago se acepta", () => {
  const nodos = [
    buscarPagos,
    nodo("l", "Loop", { source: "{{@m:Buscar pagos.payments}}", steps: [] }),
  ];
  const errores = validateFlow(nodos, [arista("m", "l")], {}, undefined, {
    actionListFields: { "mercadopago/search-payments": ["payments"] },
  });
  assert.deepEqual(
    errores.filter((e) => e.includes("raw list field")),
    []
  );
});

test("la misma referencia escrita en el cuerpo de un mail se rechaza", () => {
  const nodos = [
    buscarPagos,
    nodo("l", "Loop", { source: "{{@m:Buscar pagos.payments}}", steps: [] }),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "{{@m:Buscar pagos.payments}}",
    }),
  ];
  const errores = validateFlow(
    nodos,
    [arista("m", "l"), arista("l", "r")],
    {},
    undefined,
    {
      actionListFields: { "mercadopago/search-payments": ["payments"] },
    }
  );
  assert.equal(errores.filter((e) => e.includes("raw list field")).length, 1);
});

test("una lista declarada por el plugin se rechaza aunque el campo no esté en el respaldo por nombre", () => {
  const nodos = [
    nodo("s", "slack/get-channel-history", {}),
    nodo("r", "resend/send-email", {
      emailTo: "a@b.com",
      body: "{{@s:Historial.messages}}",
    }),
  ];
  const conDeclaracion = validateFlow(
    nodos,
    [arista("s", "r")],
    {},
    undefined,
    {
      actionListFields: { "slack/get-channel-history": ["messages"] },
    }
  );
  assert.equal(
    conDeclaracion.filter((e) => e.includes("raw list field")).length,
    1
  );
  const sinDeclaracion = validateFlow(
    nodos,
    [arista("s", "r")],
    {},
    undefined,
    {}
  );
  assert.equal(
    sinDeclaracion.filter((e) => e.includes("raw list field")).length,
    1
  );
});

test("una Fórmula puede calcular sobre la lista sin que la regla de lista la frene", () => {
  const nodos = [
    buscarPagos,
    nodo("f", "Fórmula", {
      input: '{"pagos": {{@m:Buscar pagos.payments}}}',
      expression: "$count(pagos)",
    }),
  ];
  const errores = validateFlow(nodos, [arista("m", "f")], {}, undefined, {
    actionListFields: { "mercadopago/search-payments": ["payments"] },
  });
  assert.deepEqual(
    errores.filter((e) => e.includes("raw list field")),
    []
  );
});

test("el Bucle toma la lista de source; items se rechaza con el nombre correcto", () => {
  const conItems = validarPasos([
    {
      id: "l",
      data: {
        config: {
          actionType: "Loop",
          items: "{{@m:Buscar pagos.payments}}",
          steps: [],
        },
      },
    },
  ]);
  assert.equal(conItems.errores.length, 1);
  assert.match(conItems.errores[0] ?? "", /"source"/);
  const conSource = validarPasos([
    {
      id: "l",
      data: {
        config: {
          actionType: "Loop",
          source: "{{@m:Buscar pagos.payments}}",
          steps: [],
        },
      },
    },
  ]);
  assert.deepEqual(conSource.errores, []);
});

// El mismo caso por la puerta real: workflow_crear, con un Loop que recorre
// los pagos de Mercado Pago y una condición adentro.
import { memoryRepo } from "../../lib/datos/core";
import { findTool, type McpContext } from "../../lib/mcp/tools";
import { fakeWorkflows, WORKFLOW_ID } from "../render/fixture";

const ctxMcp = (): McpContext => ({
  organizacionId: "org-1",
  usuarioId: "user-1",
  repo: memoryRepo(),
  workflows: fakeWorkflows(),
  datosHabilitado: true,
});

const crear = async (nodos: unknown[], aristas: unknown[]) => {
  const tool = findTool("workflow_crear");
  if (!tool) {
    throw new Error("falta workflow_crear");
  }
  return await tool.handler(
    { nombre: "Conciliación", nodos, aristas },
    ctxMcp()
  );
};

test("workflow_crear acepta un Loop sobre los pagos de Mercado Pago", async () => {
  const nodos = [
    {
      id: "inicio",
      type: "trigger",
      data: {
        type: "trigger",
        label: "Inicio",
        config: { triggerType: "Manual" },
      },
    },
    {
      id: "m",
      data: {
        label: "Buscar pagos",
        config: {
          actionType: "mercadopago/search-payments",
          status: "approved",
        },
      },
    },
    {
      id: "l",
      data: {
        label: "Por pago",
        config: {
          actionType: "Loop",
          source: "{{@m:Buscar pagos.payments}}",
          steps: [
            {
              id: "c",
              actionType: "Condition",
              config: { condition: '{{@item:Item.status}} === "approved"' },
            },
          ],
        },
      },
    },
  ];
  const aristas = [
    { source: "inicio", target: "m" },
    { source: "m", target: "l" },
  ];
  const result = await crear(nodos, aristas);
  assert.equal(result.contenido.ok, true, result.texto);
});

test("workflow_crear rechaza el Loop con items y dice que el campo es source", async () => {
  const nodos = [
    {
      id: "inicio",
      type: "trigger",
      data: {
        type: "trigger",
        label: "Inicio",
        config: { triggerType: "Manual" },
      },
    },
    {
      id: "m",
      data: {
        label: "Buscar pagos",
        config: { actionType: "mercadopago/search-payments" },
      },
    },
    {
      id: "l",
      data: {
        label: "Por pago",
        config: {
          actionType: "Loop",
          items: "{{@m:Buscar pagos.payments}}",
          steps: [],
        },
      },
    },
  ];
  const aristas = [
    { source: "inicio", target: "m" },
    { source: "m", target: "l" },
  ];
  const result = await crear(nodos, aristas);
  assert.equal(result.contenido.ok, false);
  assert.match(result.texto, /"source"/);
});

void WORKFLOW_ID;
