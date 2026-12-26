// requestActionCoverageError: una acción concreta nombrada en el pedido tiene que estar en el lienzo
// (TP en C-02 sin zipnova/get-shipment), sin FP cuando el pedido nombra la app y no la acción.
import { getValidActionTypes } from "../../../lib/agent/build-core";
import { requestActionCoverageError } from "../../../lib/flow-validator";

const VALID = getValidActionTypes();
const action = (a: string) => ({
  id: a.replace(/[^a-z0-9]/g, "-"),
  data: { label: a, type: "action", config: { actionType: a } },
});
const trigger = (t: string) => ({
  id: "t",
  data: { label: t, type: "trigger", config: { triggerType: "Schedule" } },
});
const loop = (steps: string[]) => ({
  id: "loop",
  data: {
    label: "Loop",
    type: "action",
    config: {
      actionType: "Loop",
      steps: steps.map((s) => ({
        id: s,
        actionType: s,
        config: { actionType: s },
      })),
    },
  },
});
const C02 =
  "Quiero tracking proactivo de envíos: cuando una orden de Tiendanube queda marcada como enviada, 1) traer el detalle del envío en Zipnova, 2) si el envío está demorado o con problema avisar por Slack al canal #envios, y 3) mandarle al cliente un WhatsApp con el estado y el tracking.";
const C06 =
  "Quiero un soporte al cliente automático. Cuando llega un mensaje de WhatsApp de un cliente: 1) traer su última orden de Tiendanube, 2) leer el contenido completo del Google Doc de preguntas frecuentes, 3) redactar una respuesta y 4) responderle por WhatsApp.";
const C18 =
  "Cuando entra una venta en Tiendanube, avisame por Slack al canal #ventas. Todo en modo maqueta, sin ejecutar nada real.";

let bad = 0;
const check = (label: string, err: string | null, want: boolean) => {
  if (!!err !== want) {
    console.log(
      `${want ? "MISS" : "FP"} ${label}:`,
      err?.slice(0, 160) ?? "sin aviso"
    );
    bad += 1;
  }
};

// TP: C-02 sin el paso de Zipnova.
check(
  "C-02 sin get-shipment",
  requestActionCoverageError(
    C02,
    [
      trigger("tiendanube/order-shipped"),
      action("slack/send-message"),
      action("whatsapp/send-message"),
    ],
    VALID
  ),
  true
);
// Sin FP: el paso está dentro del Loop.
check(
  "C-02 con get-shipment en el Loop",
  requestActionCoverageError(
    C02,
    [
      trigger("tiendanube/order-shipped"),
      loop(["zipnova/get-shipment", "slack/send-message"]),
    ],
    VALID
  ),
  false
);
// Sin FP: el detalle llega leyéndolo de list-shipments (shipments[0].status...), que es lo que pidió el usuario.
const listLoop = () =>
  ({
    id: "loop",
    data: {
      label: "Loop",
      type: "action",
      config: {
        actionType: "Loop",
        steps: [
          {
            id: "ls",
            actionType: "zipnova/list-shipments",
            config: { externalId: "{{@item:Item.id}}" },
          },
        ],
      },
    },
  }) as never;
const msg = (text: string) => ({
  id: "w",
  data: {
    label: "WhatsApp",
    type: "action",
    config: { actionType: "whatsapp/send-message", text },
  },
});
check(
  "C-02 list-shipments leyendo shipments[0]",
  requestActionCoverageError(
    C02,
    [
      trigger("tiendanube/order-shipped"),
      listLoop(),
      msg(
        "Estado: {{@envio:Envio Zipnova.shipments[0].statusDetail}} tracking {{@envio:Envio Zipnova.shipments[0].tracking}}"
      ),
    ],
    VALID
  ),
  false
);
// TP: list-shipments pero nadie lee el detalle (solo cuenta cuántos hay): el dato no llega.
check(
  "C-02 list-shipments sin leer el detalle",
  requestActionCoverageError(
    C02,
    [
      trigger("tiendanube/order-shipped"),
      listLoop(),
      msg("Hay {{@envio:Envio Zipnova.count}} envíos"),
    ],
    VALID
  ),
  true
);
// Sin FP: el pedido nombra apps, no acciones.
check(
  "C-06 solo apps",
  requestActionCoverageError(
    C06,
    [
      trigger("whatsapp/message-received"),
      action("tiendanube/get-order"),
      action("slack/send-message"),
    ],
    VALID
  ),
  false
);
check(
  "C-18 solo apps",
  requestActionCoverageError(
    C18,
    [trigger("tiendanube/order-created"), action("slack/send-message")],
    VALID
  ),
  false
);
// Slug explícito en el pedido: TP y sin FP cuando está.
check(
  "slug nombrado y ausente",
  requestActionCoverageError(
    "Armá un flujo que use zipnova/get-shipment al final.",
    [trigger("Schedule")],
    VALID
  ),
  true
);
check(
  "slug nombrado y presente",
  requestActionCoverageError(
    "Armá un flujo que use zipnova/get-shipment al final.",
    [trigger("Schedule"), action("zipnova/get-shipment")],
    VALID
  ),
  false
);
// Una app que se quita no se reclama.
check(
  "acción quitada",
  requestActionCoverageError(
    "Sacá zipnova/get-shipment y no lo uses más.",
    [trigger("Schedule")],
    VALID
  ),
  false
);
check(
  "detalle del envío quitado",
  requestActionCoverageError(
    "Sin el detalle del envío de Zipnova, avisame por Slack.",
    [trigger("Schedule"), action("slack/send-message")],
    VALID
  ),
  false
);
// Un slug que no es una acción real no genera aviso.
check(
  "slug inventado",
  requestActionCoverageError(
    "usá la accion inventada/xyz-123",
    [trigger("Schedule")],
    VALID
  ),
  false
);
if (bad) {
  console.log(`${bad} problems`);
  process.exit(1);
}
console.log("ALL-RULES8 OK");
