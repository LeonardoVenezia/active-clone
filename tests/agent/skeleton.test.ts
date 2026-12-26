// biome-ignore-all lint/suspicious/noThenProperty: los fixtures usan la clave "then" del formato del esqueleto (rama sí/no), no un thenable.
// Los dos ejemplos de la página del esqueleto corren como test: si la
// especificación se contradice, se descubre acá y no en producción.

import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_DEPTH,
  renderOutline,
  type Skeleton,
  skeletonErrors,
} from "../../lib/agent/skeleton.ts";

const reclamos: Skeleton = {
  name: "Reclamos de envíos demorados",
  trigger: {
    kind: "schedule",
    every: "15 minutos",
    what: "buscar mails nuevos con demora",
  },
  blocks: [
    {
      id: "mails",
      kind: "step",
      does: "traer los mails nuevos de la casilla",
      app: "gmail",
    },
    {
      id: "loop-mail",
      kind: "loop",
      over: "los mails nuevos",
      as: "mail",
      blocks: [
        {
          id: "numeros",
          kind: "step",
          does: "sacar los números de pedido del asunto o del cuerpo",
          app: "gmail",
        },
        {
          id: "loop-pedido",
          kind: "loop",
          over: "los pedidos de este mail",
          as: "pedido",
          blocks: [
            {
              id: "buscar",
              kind: "step",
              does: "buscar el pedido en la tienda",
              app: "tiendanube",
            },
            {
              id: "existe",
              kind: "branch",
              on: "el pedido existe",
              then: [
                {
                  id: "dias",
                  kind: "step",
                  does: "calcular los días desde la creación del pedido",
                  app: "formula",
                },
                {
                  id: "que-hacer",
                  kind: "branch",
                  on: "cuántos días pasaron",
                  then: [
                    {
                      id: "reembolso",
                      kind: "step",
                      does: "ofrecer el reembolso del envío",
                      app: "gmail",
                    },
                    {
                      id: "aviso",
                      kind: "step",
                      does: "avisar en #reclamos con número y monto",
                      app: "slack",
                    },
                  ],
                  else: [
                    {
                      id: "seguimiento",
                      kind: "step",
                      does: "avisar que estamos siguiendo el envío",
                      app: "gmail",
                    },
                  ],
                },
                {
                  id: "fila",
                  kind: "step",
                  does: "guardar la fila en la planilla Reclamos y marcarla prioritaria si el monto pasa 50.000",
                  app: "googlesheets",
                },
              ],
              else: [
                {
                  id: "no-existe",
                  kind: "step",
                  does: "responder que no encontramos ese pedido",
                  app: "gmail",
                },
                {
                  id: "corta",
                  kind: "stop",
                  why: "no hay nada más que hacer con este pedido",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const simple: Skeleton = {
  name: "Facturas al día",
  trigger: {
    kind: "schedule",
    every: "15 minutos",
    what: "buscar mails nuevos con factura",
  },
  blocks: [
    {
      id: "mails",
      kind: "step",
      does: "traer los mails nuevos con adjunto",
      app: "gmail",
    },
    {
      id: "loop",
      kind: "loop",
      over: "los mails nuevos",
      as: "mail",
      blocks: [
        {
          id: "guardar",
          kind: "step",
          does: "guardar el adjunto en la carpeta Facturas",
          app: "googledrive",
        },
        {
          id: "avisar",
          kind: "step",
          does: "avisar por Slack que llegó la factura",
          app: "slack",
        },
      ],
    },
  ],
};

const ctx = {
  apps: new Set([
    "gmail",
    "slack",
    "googlesheets",
    "googledrive",
    "tiendanube",
    "formula",
  ]),
  requestApps: ["gmail", "slack", "googlesheets", "tiendanube"],
  requestFacts: [
    { label: "la planilla Reclamos", test: /planilla reclamos/ },
    { label: "el canal #reclamos", test: /#reclamos/ },
    { label: "el umbral de 50.000", test: /50\.000/ },
  ],
};

test("el ejemplo de reclamos de la página pasa las doce reglas", () => {
  assert.deepEqual(skeletonErrors(reclamos, ctx), []);
});

test("el ejemplo simple de la página pasa las doce reglas", () => {
  assert.deepEqual(
    skeletonErrors(simple, {
      apps: ctx.apps,
      requestApps: ["gmail", "slack", "googledrive"],
    }),
    []
  );
});

test("el ejemplo de reclamos anida exactamente cinco niveles", () => {
  // Loop de mails (1) -> Loop de pedidos (2) -> rama existe (3) -> rama qué hacer (4) -> paso (5)
  assert.equal(MAX_DEPTH, 5);
  assert.deepEqual(skeletonErrors(reclamos, ctx), []);
});

test("dos Loops sobre la misma lista se rechazan", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [
      {
        id: "a",
        kind: "loop",
        over: "los pedidos",
        blocks: [{ id: "a1", kind: "step", does: "mandar mail", app: "gmail" }],
      },
      {
        id: "b",
        kind: "loop",
        over: "Los Pedidos",
        blocks: [{ id: "b1", kind: "step", does: "avisar", app: "slack" }],
      },
    ],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 6/);
});

test("cortar el flujo fuera de un Loop se rechaza", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [{ id: "corta", kind: "stop" }],
  };
  const errs = skeletonErrors(bad, ctx).join(" | ");
  assert.match(errs, /regla 5/);
  assert.match(errs, /regla 9/);
});

test("una app que no existe se rechaza", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [{ id: "a", kind: "step", does: "mandar el mail", app: "outlook" }],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 7/);
});

test("una app que el pedido nombra y no aparece se rechaza", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [{ id: "a", kind: "step", does: "mandar el mail", app: "gmail" }],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 8/);
});

test("un dato que el pedido fija y ningún bloque produce se rechaza", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [{ id: "a", kind: "step", does: "mandar el mail", app: "gmail" }],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 12/);
});

test("seis niveles de anidamiento se rechazan", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [
      {
        id: "l1",
        kind: "loop",
        over: "a",
        blocks: [
          {
            id: "l2",
            kind: "loop",
            over: "b",
            blocks: [
              {
                id: "r1",
                kind: "branch",
                on: "c",
                then: [
                  {
                    id: "r2",
                    kind: "branch",
                    on: "d",
                    then: [
                      {
                        id: "l3",
                        kind: "loop",
                        over: "e",
                        blocks: [
                          {
                            id: "s",
                            kind: "step",
                            does: "mandar el mail",
                            app: "gmail",
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 10/);
});

test("ids repetidos y bloques sin qué hacen se rechazan", () => {
  const bad = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [
      { id: "a", kind: "step", does: "", app: "gmail" },
      { id: "a", kind: "step", does: "mandar el mail", app: "gmail" },
    ],
  } as unknown as Skeleton;
  const errs = skeletonErrors(bad, ctx).join(" | ");
  assert.match(errs, /regla 2/);
});

test("un Loop vacío se rechaza", () => {
  const bad: Skeleton = {
    name: "x",
    trigger: { kind: "schedule" },
    blocks: [{ id: "l", kind: "loop", over: "los pedidos", blocks: [] }],
  };
  assert.match(skeletonErrors(bad, ctx).join(" | "), /regla 4/);
});

test("el esqueleto de reclamos se lee en palabras, con los Loops y las ramas", () => {
  const texto = renderOutline(reclamos);
  assert.match(texto, /por cada uno de los mails nuevos/);
  assert.match(texto, /por cada uno de los pedidos de este mail/);
  assert.match(texto, /si el pedido existe/);
  assert.match(texto, /si no/);
  assert.match(texto, /corto ahí/);
  assert.match(texto, /guardar la fila en la planilla Reclamos/);
});

test("el esqueleto simple se lee corto, sin ramas", () => {
  const texto = renderOutline(simple);
  assert.ok(!/si /.test(texto));
  assert.match(texto, /guardar el adjunto/);
});
