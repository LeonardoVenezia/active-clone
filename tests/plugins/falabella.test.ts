import assert from "node:assert/strict";
import { test } from "node:test";
import {
  falabellaBody,
  falabellaError,
  parseOrderItems,
  parseOrders,
  signParams,
} from "../../plugins/falabella/api";

test("la firma ordena los parametros por nombre", async () => {
  const withKey = await signParams({ B: "2", A: "1" }, "clave");
  const sameOrder = await signParams({ A: "1", B: "2" }, "clave");
  const otherKey = await signParams({ A: "1", B: "2" }, "otra");
  assert.equal(withKey, sameOrder);
  assert.notEqual(withKey, otherKey);
  assert.match(withKey, /^[0-9a-f]{64}$/u);
});

test("el cuerpo sale de SuccessResponse y el error de ErrorResponse", () => {
  assert.deepEqual(falabellaBody({ SuccessResponse: { Body: { Ok: 1 } } }), { Ok: 1 });
  assert.equal(falabellaBody({ ErrorResponse: { Head: {} } }), null);
  assert.equal(falabellaBody(null), null);
  assert.equal(
    falabellaError({ ErrorResponse: { Head: { ErrorCode: "E001", ErrorMessage: "Falta Action" } } }),
    "Falta Action (E001)"
  );
  assert.equal(falabellaError({ ErrorResponse: { Head: {} } }), "Falabella devolvio un error sin detalle");
  assert.equal(falabellaError({ SuccessResponse: {} }), "");
});

test("las ordenes se normalizan y toleran una sola", () => {
  const one = parseOrders({
    Orders: {
      Order: {
        OrderId: "123",
        Status: "pending",
        CreatedAt: "2026-12-27 10:00:00",
        Price: "19900",
        Addresses: { Shipping: { FirstName: "Ana", LastName: "Perez" } },
        Items: { OrderItem: [{ OrderItemId: "1" }, { OrderItemId: "2" }] },
      },
    },
  });
  assert.equal(one.length, 1);
  assert.equal(one[0].customerName, "Ana Perez");
  assert.equal(one[0].itemsCount, 2);
  assert.equal(one[0].price, 19900);
  assert.deepEqual(parseOrders({}), []);
  assert.deepEqual(parseOrders(null), []);
});

test("los items se normalizan", () => {
  const items = parseOrderItems({
    OrderItems: {
      OrderItem: [
        { OrderItemId: "9", OrderId: "123", SellerSku: "BUZ-M", Name: "Buzo", Quantity: "2", PaidPrice: "39800", Status: "pending" },
      ],
    },
  });
  assert.equal(items[0].sku, "BUZ-M");
  assert.equal(items[0].quantity, 2);
  assert.equal(items[0].price, 39800);
  assert.deepEqual(parseOrderItems({}), []);
  assert.deepEqual(parseOrderItems(undefined), []);
});
