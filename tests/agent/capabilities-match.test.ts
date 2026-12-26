// Resumen de capacidades por pedido: qué apps se detectan y que el texto nunca
// pase el tope (el catálogo entero en el prompt ya nos costó caro una vez).

import assert from "node:assert/strict";
import test from "node:test";

import {
  assembleBrief,
  detectApps,
  type KnownApp,
} from "../../lib/agent/capabilities-match.ts";

const KNOWN: KnownApp[] = [
  { id: "tiendanube", name: "Tiendanube", aliases: ["tienda nube"] },
  { id: "slack", name: "Slack" },
  {
    id: "googlesheets",
    name: "Google Sheets",
    aliases: ["sheets", "planilla"],
  },
  { id: "mercadopago", name: "Mercado Pago", aliases: ["mp"] },
];

test("detecta las apps mencionadas y respeta el orden del texto", () => {
  const apps = detectApps(
    "Quiero que cuando llegue un mail a Slack, guarde en la planilla y avise por Tiendanube",
    KNOWN
  );
  assert.deepEqual(apps, ["slack", "googlesheets", "tiendanube"]);
});

test("no inventa apps que el texto no menciona", () => {
  assert.deepEqual(detectApps("Quiero un flujo que mande un mail", KNOWN), []);
});

test("el texto del resumen no pasa el tope y dice qué recortó", () => {
  const apps = KNOWN.map((a) => ({
    id: a.id,
    name: a.name,
    actions: Array.from({ length: 12 }, (_, i) => `accion-${a.id}-${i}`),
    status: "not_connected" as const,
    description: "x".repeat(80),
  }));
  const brief = assembleBrief({
    apps,
    builtInSteps: ["Loop", "Fórmula"],
    maxChars: 600,
  });
  assert.ok(brief.text.length <= 600, `quedó en ${brief.text.length}`);
  assert.ok(brief.dropped.length > 0);
  assert.match(brief.text, /Recortado por tamaño/);
});

test("con lugar de sobra entran todas y el estado se dice en castellano", () => {
  const brief = assembleBrief({
    apps: [
      {
        id: "slack",
        name: "Slack",
        actions: ["send-message"],
        status: "connected",
      },
      {
        id: "tiendanube",
        name: "Tiendanube",
        actions: ["search-orders"],
        status: "not_connected",
      },
    ],
    external: ["gmail"],
    builtInSteps: ["Loop"],
    maxChars: 4000,
  });
  assert.deepEqual(brief.included, ["slack", "tiendanube", "gmail"]);
  assert.deepEqual(brief.dropped, []);
  assert.match(brief.text, /CONECTADA/);
  assert.match(brief.text, /sin conectar/);
  assert.match(brief.text, /find_external_apps/);
});

test("una app mencionada y no nativa se marca como externa, no se describe como si existiera", () => {
  const brief = assembleBrief({
    apps: [],
    external: ["notion"],
    builtInSteps: ["Loop"],
  });
  assert.match(brief.text, /Apps externas mencionadas/);
  assert.match(brief.text, /notion/);
});
