// Armado en segundo plano: las reglas puras (cuándo va al proceso, qué se le
// muestra al usuario y cuántas rondas correctivas se corren). Sin base de datos.

import assert from "node:assert/strict";
import test from "node:test";

import {
  buildJobView,
  canCancelStatus,
  isActiveStatus,
  isBuildTurn,
  isStructuralError,
  phaseDetail,
  phaseLabel,
  shouldRunAnotherRound,
} from "../../lib/agent/build-job-view.ts";

const PEDIDO_LARGO =
  "Quiero un flujo para manejar los reclamos de envíos demorados de mi tienda. Cuando llegue un mail a mi casilla con la palabra demora o no llegó, el flujo tiene que sacar el número de pedido del asunto, buscar ese pedido en Tiendanube, calcular cuántos días pasaron desde el despacho y, si pasaron diez días o más, mandarle al cliente un mail ofreciéndole el reembolso del envío y avisarme a mí por Slack.";

test("un pedido largo que describe un flujo va al proceso en segundo plano", () => {
  assert.equal(
    isBuildTurn({
      text: PEDIDO_LARGO,
      canvasNodes: 0,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    true
  );
});

test("una pregunta no se manda al proceso aunque mencione el flujo", () => {
  assert.equal(
    isBuildTurn({
      text: "¿Qué pasa si el flujo no encuentra el pedido en Tiendanube?",
      canvasNodes: 0,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    false
  );
});

test("un pedido explícito de armado y un plan confirmado van al proceso", () => {
  assert.equal(
    isBuildTurn({
      text: "armalo",
      canvasNodes: 0,
      explicitBuildIntent: true,
      recentlyConfirmedPlan: false,
    }),
    true
  );
  assert.equal(
    isBuildTurn({
      text: "sí, dale",
      canvasNodes: 0,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: true,
    }),
    true
  );
});

test("una respuesta a las preguntas que pide armar va al proceso aunque el verbo no esté al principio", () => {
  assert.equal(
    isBuildTurn({
      text: "Sí, dale: Gmail, Tiendanube, Slack y Google Sheets. Para los días usá la fecha de creación. Armá el flujo con revisión cada 15 minutos.",
      canvasNodes: 0,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    true
  );
});

test("una edición sobre un lienzo con pasos va al proceso; sobre un lienzo vacío no", () => {
  assert.equal(
    isBuildTurn({
      text: "sacá el último paso",
      canvasNodes: 3,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    true
  );
  assert.equal(
    isBuildTurn({
      text: "sacá el último paso",
      canvasNodes: 0,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    false
  );
});

test("charla corta se queda en el request", () => {
  assert.equal(
    isBuildTurn({
      text: "gracias, después lo vemos",
      canvasNodes: 2,
      explicitBuildIntent: false,
      recentlyConfirmedPlan: false,
    }),
    false
  );
});

test("la primera ronda correctiva se corre siempre que haya errores", () => {
  assert.deepEqual(
    shouldRunAnotherRound({
      roundsDone: 0,
      maxRounds: 3,
      errorsBefore: 3,
      errorsAfter: 3,
      remaining: ["grafo: algo"],
      graphChanged: false,
      outOfTime: false,
    }),
    { run: true, reason: "primera-ronda" }
  );
});

test("no se insiste cuando la ronda anterior no arregló nada", () => {
  const d = shouldRunAnotherRound({
    roundsDone: 1,
    maxRounds: 3,
    errorsBefore: 2,
    errorsAfter: 2,
    remaining: ["grafo: algo"],
    graphChanged: true,
    outOfTime: false,
  });
  assert.equal(d.run, false);
  assert.equal(d.reason, "no-arreglo-nada");
});

test("no se insiste con huecos de contenido: repetir la misma pasada no los cierra", () => {
  const d = shouldRunAnotherRound({
    roundsDone: 1,
    maxRounds: 3,
    errorsBefore: 4,
    errorsAfter: 2,
    remaining: ["consistencia: la condición pregunta otra cosa que lo pedido"],
    graphChanged: true,
    outOfTime: false,
  });
  assert.equal(d.run, false);
  assert.equal(d.reason, "solo-huecos-de-contenido");
});

test("se insiste mientras queden errores de estructura y la ronda haya arreglado algo", () => {
  const d = shouldRunAnotherRound({
    roundsDone: 1,
    maxRounds: 3,
    errorsBefore: 5,
    errorsAfter: 2,
    remaining: [
      "grafo: el paso 3 no está unido al flujo",
      "semántica: referencia a un paso posterior",
    ],
    graphChanged: true,
    outOfTime: false,
  });
  assert.equal(d.run, true);
  assert.equal(d.reason, "quedan-errores-de-estructura");
});

test("con el tiempo agotado no se arranca otra ronda", () => {
  const d = shouldRunAnotherRound({
    roundsDone: 0,
    maxRounds: 3,
    errorsBefore: 1,
    errorsAfter: 1,
    remaining: ["grafo: algo"],
    graphChanged: true,
    outOfTime: true,
  });
  assert.equal(d.run, false);
  assert.equal(d.reason, "sin-tiempo");
});

test("la estructura se distingue del contenido", () => {
  assert.equal(isStructuralError("grafo: el paso no está unido"), true);
  assert.equal(
    isStructuralError("semántica: referencia a un paso posterior"),
    true
  );
  assert.equal(
    isStructuralError("consistencia: la condición no dice lo pedido"),
    false
  );
});

test("el estado que ve el usuario está en castellano y sin jerga", () => {
  assert.equal(phaseLabel("first"), "Armando el flujo en el lienzo");
  assert.equal(phaseLabel("corrective"), "Corrigiendo lo que no cerraba");
  const detalle = phaseDetail({
    phase: "corrective",
    nodes: 6,
    round: 2,
    maxRounds: 3,
    status: "running",
  });
  assert.match(detalle, /Corrección 2 de 3/);
  assert.match(detalle, /6 pasos/);
  assert.doesNotMatch(detalle, /node|graph|loop|step/i);
});

test("se puede cancelar mientras corre y no después", () => {
  assert.equal(canCancelStatus("running"), true);
  assert.equal(canCancelStatus("queued"), true);
  assert.equal(canCancelStatus("partial"), false);
  assert.equal(isActiveStatus("running"), true);
  assert.equal(isActiveStatus("done"), false);
});

test("la vista pública del trabajo trae lo que el chat necesita", () => {
  const view = buildJobView({
    id: "job-1",
    status: "partial",
    phase: "finished",
    nodes: [{ id: "n1", type: "action", data: { label: "Buscar pedido" } }],
    edges: [],
    name: "Reclamos de envíos",
    text: "Listo, lo armé.",
    missing: [
      "«Buscar pedido»: usa datos de un paso que no se ejecuta antes que él.",
    ],
    rounds: 2,
    createdAt: new Date(Date.now() - 42_000).toISOString(),
    finishedAt: new Date().toISOString(),
    result: {
      validation: ["grafo: algo"],
      timedOut: false,
      interrupted: false,
      closeReason: "rounds-exhausted",
    },
  });
  assert.equal(view.canCancel, false);
  assert.equal(view.nodes.length, 1);
  assert.match(view.detail, /incompleto/i);
  assert.ok(view.elapsedMs >= 40_000);
  assert.equal(view.result?.validation.length, 1);
});
