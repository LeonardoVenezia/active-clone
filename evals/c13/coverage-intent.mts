// Offline: the request's own words must trigger the Loop and Condition checks even when the model's plan leaves them out,
// and must NOT trigger them when the request takes the per-item/conditional reading away.
import Module from "node:module"; import { createRequire } from "node:module";
const r = createRequire(import.meta.url); const stub = r.resolve("../../evals/semantic/stubs/server-only.ts");
const o = (Module as any)._resolveFilename; (Module as any)._resolveFilename = function (q: string, ...a: any[]) { return q === "server-only" ? stub : o.call(this, q, ...a); };
const { perItemLoopError, conditionalBranchError, triggerDowngradeError } = await import("../../lib/flow-validator");
const none = [] as never[];
const trig = (actionType: string) => [{ id: "t", data: { label: "t", type: "trigger", config: { actionType } } }] as never[];
const res: [string, boolean][] = [];
res.push(["para cada pide Loop", !!perItemLoopError("2) para cada una redactar una respuesta, y 3) avisar", none)]);
res.push(["sin responder no niega el para cada", !!perItemLoopError("buscar las preguntas que quedaron sin responder, 2) para cada una redactar", none)]);
res.push(["no hace falta para cada no pide Loop", perItemLoopError("no hace falta para cada uno, un solo mensaje", none) === null]);
res.push(["pedido sin per-item no pide Loop", perItemLoopError("avisar a Slack cuando entra una venta", none) === null]);
const c04 = "cuando se abandona un carrito, 1) esperar 2 horas, 2) si el carrito tiene un total mayor a $50.000 armar un mensaje con un cupon, y si no un mensaje simple";
res.push(["si/si no con monto pide Condition", !!conditionalBranchError(c04, none)]);
res.push(["pedido sin condicional no pide Condition", conditionalBranchError("avisar por Slack cuando entra una venta", none) === null]);
res.push(["por cada pedido con trigger de pedido no pide Loop", perItemLoopError("por cada pedido mandale un WhatsApp al cliente", trig("tiendanube/order-created")) === null]);
res.push(["para cada item de la orden si pide Loop", !!perItemLoopError("para cada item de la orden revisar stock", trig("tiendanube/order-created"))]);
res.push(["para cada una sobre trigger de pregunta si pide Loop", !!perItemLoopError("para cada una redactar una respuesta", trig("mercadolibre/question-received"))]);
res.push(["por cada cliente con trigger de horario si pide Loop", !!perItemLoopError("por cada cliente mandale un mail", [{ id: "t", data: { label: "t", type: "trigger", config: { triggerType: "Schedule" } } }] as never[])]);
res.push(["por cada pago con trigger de pago no pide Loop", perItemLoopError("por cada pago avisame", trig("mercadopago/payment-updated")) === null]);
const sched = [{ id: "t", data: { label: "t", type: "trigger", config: { triggerType: "Schedule" } } }] as never[];
const evt = [{ id: "t", data: { label: "t", type: "trigger", config: { actionType: "mercadolibre/order-created" } } }] as never[];
res.push(["evento -> schedule sin pedirlo se reclama", !!triggerDowngradeError(["tiendanube/order-created"], sched, "Ahora lo mismo pero para Mercado Libre.")]);
res.push(["evento -> evento no se reclama", triggerDowngradeError(["tiendanube/order-created"], evt, "Ahora lo mismo pero para Mercado Libre.") === null]);
res.push(["evento -> schedule pedido no se reclama", triggerDowngradeError(["tiendanube/order-created"], sched, "Mejor revisalo cada 15 minutos.") === null]);
res.push(["schedule -> schedule no se reclama", triggerDowngradeError(["Schedule"], sched, "Cambia el horario a las 10.") === null]);
for (const [n, ok] of res) console.log(ok ? "PASS" : "FAIL", n);
console.log(res.every((x) => x[1]) ? "ALL PASS" : "SOME FAIL");
