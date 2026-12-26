// Offline: requestCoverageError must not demand an app the request/plan is removing, and must still catch a dropped one.
import Module from "node:module"; import { createRequire } from "node:module";
const r = createRequire(import.meta.url); const stub = r.resolve("../../evals/semantic/stubs/server-only.ts");
const o = (Module as any)._resolveFilename; (Module as any)._resolveFilename = function (q: string, ...a: any[]) { return q === "server-only" ? stub : o.call(this, q, ...a); };
const { requestCoverageError } = await import("../../lib/flow-validator");
const node = (label: string, actionType: string) => ({ id: label, data: { label, config: { actionType } } }) as never;
const res: [string, boolean][] = [];
res.push(["una app pedida y ausente se reclama", !!requestCoverageError("Cuando entra una venta, avisame por Slack al canal #ventas.", [node("Venta", "tiendanube/order-created")])]);
res.push(["un plan que elimina Slack no lo reclama", requestCoverageError("Se elimina el paso de Slack y en su lugar va Avisar por mail (Gmail).", [node("Mail", "composio/run-tool"), node("Mail2", "gmail")]) === null]);
res.push(["en vez de Slack no lo reclama", requestCoverageError("En vez de Slack, mandar un mail por Gmail.", [node("Mail", "gmail")]) === null]);
res.push(["eliminar WhatsApp no lo reclama, Slack si", requestCoverageError("Elimina el paso de WhatsApp y avisa por Slack.", [node("Aviso", "slack/send-message")]) === null]);
res.push(["sin Slack no lo reclama", requestCoverageError("Un mail al cliente, sin Slack.", [node("Mail", "gmail")]) === null]);
const live = [node("Venta", "tiendanube/order-paid"), node("Aviso", "whatsapp/send-message")];
res.push(["pedido de sacar la app gana sobre un plan viejo", requestCoverageError("Plan: venta en Tiendanube, avisar por WhatsApp. Anotar en Google Sheets.", live, "Sacar el paso de Google Sheets del flujo") === null]);
res.push(["pedido de agregar la app la sigue reclamando", !!requestCoverageError("Plan: venta en Tiendanube, avisar por WhatsApp. Anotar en Google Sheets.", live, "sumale una fila en Google Sheets")]);
for (const [n, ok] of res) console.log(ok ? "PASS" : "FAIL", n);
console.log(res.every(x => x[1]) ? "ALL PASS" : "SOME FAIL");
