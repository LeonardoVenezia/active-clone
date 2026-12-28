import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildInvoice,
  hasHoldedCredentials,
  holdedError,
  parseInvoice,
  parseInvoices,
  parseItems,
} from "../../plugins/holded/api";

test("las credenciales piden la api key", () => {
  assert.equal(hasHoldedCredentials({}), false);
  assert.equal(hasHoldedCredentials({ HOLDED_API_KEY: "k" }), true);
});

test("las lineas tienen que traer nombre, unidades y precio", () => {
  const ok = parseItems('[{"name":"Buzo","units":2,"price":45.99,"sku":"B-1"}]');
  assert.ok("items" in ok);
  assert.equal(ok.items[0].units, 2);
  assert.equal(ok.items[0].sku, "B-1");
  assert.match((parseItems("") as { error: string }).error, /al menos una linea/u);
  assert.match((parseItems("nada") as { error: string }).error, /JSON valido/u);
  assert.match((parseItems("[]") as { error: string }).error, /vacia/u);
  assert.match((parseItems('[{"units":1,"price":1}]') as { error: string }).error, /nombre/u);
  assert.match(
    (parseItems('[{"name":"X","units":0,"price":1}]') as { error: string }).error,
    /unidades/u
  );
});

test("la factura arma contact_id, lineas y fechas", () => {
  const ok = buildInvoice({
    contactId: "5f3a",
    date: "2026-12-27",
    dueDate: "2027-01-26",
    currency: "eur",
    itemsJson: '[{"name":"Buzo","units":1,"price":45.99}]',
  });
  assert.ok("body" in ok);
  assert.equal(ok.body.contact_id, "5f3a");
  assert.equal(ok.body.currency, "EUR");
  assert.equal(ok.body.due_date, "2027-01-26");
  assert.equal((ok.body.items as unknown[]).length, 1);

  assert.match((buildInvoice({}) as { error: string }).error, /contacto/u);
  assert.match(
    (buildInvoice({ contactId: "x", date: "27/12/2026", itemsJson: '[{"name":"A","units":1,"price":1}]' }) as { error: string }).error,
    /yyyy-MM-dd/u
  );
});

test("la factura y el listado se normalizan", () => {
  const invoice = parseInvoice({ id: "i1", number: 24, contact_name: "Ana", date: "2026-12-27", total: 45.99, status: "pending" });
  assert.equal(invoice.number, "24");
  assert.equal(invoice.total, 45.99);
  assert.equal(parseInvoice(null).id, "");
  assert.equal(parseInvoices([{ id: "a" }, { id: "b" }]).length, 2);
  assert.equal(parseInvoices({ data: [{ id: "c" }] }).length, 1);
  assert.deepEqual(parseInvoices(null), []);
});

test("el error problem+json se lee", () => {
  assert.equal(
    holdedError({ title: "Unauthorized", status: 401, detail: "Invalid API token format." }),
    "Unauthorized: Invalid API token format."
  );
  assert.equal(holdedError({ detail: "solo detalle" }), "solo detalle");
  assert.equal(holdedError(null), "");
});
