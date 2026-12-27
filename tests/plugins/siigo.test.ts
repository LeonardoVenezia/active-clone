import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildInvoice,
  DEFAULT_PARTNER_ID,
  hasSiigoCredentials,
  parseCustomers,
  parseInvoice,
  parseItems,
  parseProducts,
  partnerId,
  siigoError,
} from "../../plugins/siigo/api";

test("las credenciales piden usuario y access key", () => {
  assert.equal(hasSiigoCredentials({}), false);
  assert.equal(hasSiigoCredentials({ SIIGO_USERNAME: "leo" }), false);
  assert.equal(
    hasSiigoCredentials({ SIIGO_USERNAME: "leo", SIIGO_ACCESS_KEY: "k" }),
    true
  );
});

test("el Partner-Id cae en el valor por defecto y respeta el configurado", () => {
  assert.equal(partnerId({}), DEFAULT_PARTNER_ID);
  assert.equal(partnerId({ SIIGO_PARTNER_ID: "   " }), DEFAULT_PARTNER_ID);
  assert.equal(partnerId({ SIIGO_PARTNER_ID: "mi-app" }), "mi-app");
});

test("el error de la API y el de /auth se traducen igual", () => {
  const api = {
    Status: 401,
    Errors: [
      {
        Code: "unauthorized",
        Message: "Verify the authorization header",
        Params: [],
        Detail: "doc",
      },
    ],
  };
  assert.match(siigoError(api), /rechazo las credenciales/u);
  const auth = {
    status: 400,
    errors: [{ code: "parameter_required", message: "The field username is required" }],
  };
  assert.match(siigoError(auth), /Falta un dato obligatorio/u);
  const header = { Status: 400, Errors: [{ Code: "header_required", Message: "x" }] };
  assert.match(siigoError(header), /Partner-Id/u);
  const notFound = { statusCode: 404, message: "Resource not found" };
  assert.equal(siigoError(notFound), "Resource not found");
  assert.equal(siigoError(null), "");
  assert.equal(siigoError({ Status: 500 }), "Siigo respondio 500");
});

test("los items tienen que ser JSON con code, cantidad y precio", () => {
  const ok = parseItems('[{"code":"001","quantity":2,"price":19900}]');
  assert.ok("items" in ok);
  assert.equal(ok.items[0].quantity, 2);
  assert.equal(ok.items[0].price, 19900);
  assert.match((parseItems("") as { error: string }).error, /Falta al menos un item/u);
  assert.match((parseItems("no es json") as { error: string }).error, /JSON valido/u);
  assert.match((parseItems("[]") as { error: string }).error, /vacia/u);
  assert.match((parseItems('["x"]') as { error: string }).error, /objeto/u);
  assert.match((parseItems('[{"quantity":1,"price":1}]') as { error: string }).error, /codigo/u);
  assert.match(
    (parseItems('[{"code":"001","quantity":0,"price":1}]') as { error: string }).error,
    /cantidad/u
  );
});

test("la factura se arma con los campos que Siigo pide", () => {
  const built = buildInvoice({
    documentId: "24",
    date: "2026-12-27",
    customerIdentification: "900123456",
    sellerId: "7",
    itemsJson: '[{"code":"001","quantity":1,"price":19900}]',
    stampSend: "true",
    mailSend: "no",
  });
  assert.ok("body" in built);
  assert.deepEqual(built.body.document, { id: 24 });
  assert.deepEqual(built.body.customer, { identification: "900123456", branch_office: 0 });
  assert.equal(built.body.seller, 7);
  assert.deepEqual(built.body.stamp, { send: true });
  assert.equal(built.body.mail, undefined);
  assert.equal(built.body.observations, undefined);

  assert.match((buildInvoice({}) as { error: string }).error, /tipo de comprobante/u);
  assert.match(
    (buildInvoice({ documentId: "24" }) as { error: string }).error,
    /vendedor/u
  );
  assert.match(
    (buildInvoice({ documentId: "24", sellerId: "7" }) as { error: string }).error,
    /identificacion del cliente/u
  );
  assert.match(
    (
      buildInvoice({
        documentId: "24",
        sellerId: "7",
        customerIdentification: "900",
        date: "27/12/2026",
      }) as { error: string }
    ).error,
    /yyyy-MM-dd/u
  );
});

test("la fecha por defecto es hoy y la factura se normaliza", () => {
  const built = buildInvoice({
    documentId: "24",
    sellerId: "7",
    customerIdentification: "900",
    itemsJson: '[{"code":"001","quantity":1,"price":1}]',
  });
  assert.ok("body" in built);
  assert.match(String(built.body.date), /^\d{4}-\d{2}-\d{2}$/u);

  const invoice = parseInvoice({
    id: "abc-1",
    name: "FV-1-42",
    number: 42,
    date: "2026-12-27",
    total: 19900.5,
    status: "Open",
  });
  assert.equal(invoice.id, "abc-1");
  assert.equal(invoice.number, "42");
  assert.equal(invoice.total, 19900.5);
  assert.equal(parseInvoice(null).id, "");
});

test("clientes y productos toleran lista, objeto y campos raros", () => {
  const customers = parseCustomers([
    { id: "c1", identification: 900123456, name: ["Ferreteria", "La 70"], active: true },
    { id: "c2", identification: "800", name: "Solo texto" },
  ]);
  assert.equal(customers[0].identification, "900123456");
  assert.equal(customers[0].name, "Ferreteria La 70");
  assert.equal(customers[0].active, true);
  assert.equal(customers[1].active, false);
  assert.deepEqual(parseCustomers({ results: [{ id: "x" }] }).length, 1);
  assert.deepEqual(parseCustomers(null), []);

  const products = parseProducts([
    { id: "p1", code: "001", name: "Buzo", price: [{ currency_code: "COP", price: 89900 }], stock: 12, active: true },
  ]);
  assert.equal(products[0].price, 89900);
  assert.equal(products[0].stock, 12);
  assert.deepEqual(parseProducts(undefined), []);
});
