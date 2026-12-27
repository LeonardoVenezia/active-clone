import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authHeader,
  base64,
  normalizeStoreUrl,
  parseOrder,
  parseProduct,
} from "../../plugins/woocommerce/api";

test("la URL de la tienda se normaliza", () => {
  assert.equal(normalizeStoreUrl("mitienda.com"), "https://mitienda.com");
  assert.equal(
    normalizeStoreUrl("https://mitienda.com/"),
    "https://mitienda.com"
  );
  assert.equal(
    normalizeStoreUrl("https://mitienda.com/tienda/"),
    "https://mitienda.com/tienda"
  );
});

test("una URL invalida devuelve null", () => {
  for (const value of [undefined, "", " ", "https://", "sin punto"]) {
    assert.equal(normalizeStoreUrl(value), null);
  }
});

test("el header Basic usa key y secret", () => {
  assert.equal(base64("ck_1:cs_2"), "Y2tfMTpjc18y");
  assert.equal(authHeader("ck_1", "cs_2"), `Basic ${base64("ck_1:cs_2")}`);
});

test("el pedido se normaliza", () => {
  const order = parseOrder({
    id: 1234,
    number: "1234",
    status: "processing",
    total: "19900.00",
    currency: "ARS",
    date_created: "2026-12-27T10:00:00",
    billing: { first_name: "Ana", last_name: "Perez", email: "ana@correo.com" },
    line_items: [
      { name: "Remera &amp; <b>negra</b>", quantity: 2, total: "39800.00" },
    ],
  });
  assert.equal(order.id, 1234);
  assert.equal(order.total, 19_900);
  assert.equal(order.customerName, "Ana Perez");
  assert.equal(order.items[0].name, "Remera & negra");
  assert.equal(order.items[0].quantity, 2);
});

test("un pedido invalido devuelve campos vacios y no rompe", () => {
  for (const payload of [null, undefined, "texto", [], {}]) {
    const order = parseOrder(payload);
    assert.equal(order.id, 0);
    assert.equal(order.status, "");
    assert.equal(order.total, 0);
    assert.deepEqual(order.items, []);
  }
});

test("el producto se normaliza y el stock nulo se respeta", () => {
  const product = parseProduct({
    id: 7,
    name: "Buzo <b>canguro</b>",
    sku: "BUZ-M",
    price: "25900",
    stock_quantity: 12,
    status: "publish",
  });
  assert.equal(product.name, "Buzo canguro");
  assert.equal(product.stock, 12);
  assert.equal(parseProduct({ id: 8 }).stock, null);
  assert.equal(parseProduct(null).id, 0);
});
