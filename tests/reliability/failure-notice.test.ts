import assert from "node:assert/strict";
import test from "node:test";

import {
  consecutiveFailures,
  FAILURE_NOTICE_WINDOW_MINUTES,
  failureNoticeContent,
  shouldSendFailureNotice,
} from "../../lib/reliability/failure-notice";

test("avisa la primera vez", () => {
  const decision = shouldSendFailureNotice({
    lastNotifiedAt: null,
    now: new Date("2026-12-26T22:00:00-03:00"),
  });
  assert.equal(decision.send, true);
  assert.equal(decision.reason, "first-failure");
});

test("no avisa dos veces dentro de la ventana", () => {
  const decision = shouldSendFailureNotice({
    lastNotifiedAt: new Date("2026-12-26T21:30:00-03:00"),
    now: new Date("2026-12-26T22:00:00-03:00"),
  });
  assert.equal(decision.send, false);
  assert.equal(decision.reason, "recently-notified");
});

test("vuelve a avisar cuando pasa la ventana", () => {
  const decision = shouldSendFailureNotice({
    lastNotifiedAt: new Date("2026-12-26T20:00:00-03:00"),
    now: new Date("2026-12-26T22:00:00-03:00"),
    windowMinutes: FAILURE_NOTICE_WINDOW_MINUTES,
  });
  assert.equal(decision.send, true);
  assert.equal(decision.reason, "window-passed");
});

test("diez corridas falladas seguidas no son diez mails", () => {
  const now = new Date("2026-12-26T22:00:00-03:00");
  let lastNotifiedAt: Date | null = null;
  let sent = 0;
  for (let i = 0; i < 10; i++) {
    const decision = shouldSendFailureNotice({
      lastNotifiedAt,
      now: new Date(now.getTime() + i * 60_000),
    });
    if (decision.send) {
      sent += 1;
      lastNotifiedAt = new Date(now.getTime() + i * 60_000);
    }
  }
  assert.equal(sent, 1);
});

test("el mail dice qué pasó, en qué paso y qué hacer, sin JSON", () => {
  const content = failureNoticeContent({
    workflowName: "Pedidos a planilla",
    stepName: "Crear pedido en Tiendanube",
    business: {
      title: "Un dato de \"Crear pedido\" no es válido",
      detail: "El dato que se mandó en \"customerEmail\" no fue aceptado.",
      hint: "Corregí ese dato en el paso y volvé a intentar.",
    },
    when: new Date("2026-12-26T22:00:00-03:00"),
    streak: 3,
    runUrl: "https://active-clone.vercel.app/history?run=abc",
  });
  assert.match(content.subject, /Falló "Pedidos a planilla"/);
  assert.match(content.text, /Paso: Crear pedido en Tiendanube/);
  assert.match(content.text, /Ya son 3 corridas seguidas/);
  assert.match(content.text, /Qué hacer: Corregí ese dato/);
  assert.match(content.text, /history\?run=abc/);
  assert.match(content.text, /60 minutos/);
  assert.doesNotMatch(content.text, /\{/);
});

test("cuenta la racha hasta el último éxito", () => {
  assert.equal(
    consecutiveFailures([
      { status: "error" },
      { status: "error" },
      { status: "success" },
      { status: "error" },
    ]),
    2
  );
  assert.equal(consecutiveFailures([]), 0);
});
