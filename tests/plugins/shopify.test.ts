import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apiVersion,
  buildGid,
  DEFAULT_API_VERSION,
  graphqlErrors,
  nodesOf,
  normalizeShopDomain,
  numericId,
  parseOrderNode,
  parseProductNode,
} from "../../plugins/shopify/api";

test("el dominio se normaliza a .myshopify.com", () => {
  assert.equal(normalizeShopDomain("mitienda"), "mitienda.myshopify.com");
  assert.equal(
    normalizeShopDomain("MiTienda.myshopify.com"),
    "mitienda.myshopify.com"
  );
  assert.equal(
    normalizeShopDomain("https://mitienda.myshopify.com/admin"),
    "mitienda.myshopify.com"
  );
});

test("un dominio invalido devuelve null", () => {
  for (const value of [
    undefined,
    "",
    "  ",
    "mitienda.com",
    "https://",
    "con espacio",
  ]) {
    assert.equal(normalizeShopDomain(value), null);
  }
});

test("la version de la API cae en el default si no tiene forma valida", () => {
  assert.equal(apiVersion("2026-04"), "2026-04");
  assert.equal(apiVersion(""), DEFAULT_API_VERSION);
  assert.equal(apiVersion("2026-4"), DEFAULT_API_VERSION);
  assert.equal(apiVersion(undefined), DEFAULT_API_VERSION);
});

test("los IDs se arman y se leen como GID", () => {
  assert.equal(buildGid("Order", "123"), "gid://shopify/Order/123");
  assert.equal(
    buildGid("Order", "gid://shopify/Order/9"),
    "gid://shopify/Order/9"
  );
  assert.equal(buildGid("Order", "abc"), null);
  assert.equal(buildGid("Order", ""), null);
  assert.equal(numericId("gid://shopify/Order/123"), "123");
  assert.equal(numericId(undefined), "");
});

test("el pedido se normaliza desde GraphQL", () => {
  const order = parseOrderNode({
    id: "gid://shopify/Order/123",
    name: "#1001",
    createdAt: "2026-12-27T10:00:00Z",
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    totalPriceSet: { shopMoney: { amount: "19900.0", currencyCode: "ARS" } },
    customer: { displayName: "Ana Perez", email: "ana@correo.com" },
    lineItems: { nodes: [{ title: "Remera negra", quantity: 2 }] },
  });
  assert.equal(order.name, "#1001");
  assert.equal(order.total, 19_900);
  assert.equal(order.currency, "ARS");
  assert.equal(order.items[0].quantity, 2);
});

test("un pedido invalido devuelve campos vacios", () => {
  for (const payload of [null, undefined, "texto", [], {}]) {
    const order = parseOrderNode(payload);
    assert.equal(order.id, "");
    assert.equal(order.total, 0);
    assert.deepEqual(order.items, []);
  }
});

test("el producto se normaliza con variantes y stock nulo", () => {
  const product = parseProductNode({
    id: "gid://shopify/Product/7",
    title: "Buzo",
    status: "ACTIVE",
    totalInventory: 12,
    variants: {
      nodes: [
        {
          id: "gid://shopify/ProductVariant/1",
          sku: "BUZ-M",
          price: "25900.0",
          inventoryQuantity: 5,
        },
      ],
    },
  });
  assert.equal(product.inventory, 12);
  assert.equal(product.variants[0].price, 25_900);
  assert.equal(product.variants[0].inventory, 5);
  assert.equal(parseProductNode({ id: "x" }).inventory, null);
});

test("las conexiones se leen con nodes y los errores de GraphQL se juntan", () => {
  assert.deepEqual(nodesOf({ nodes: [1, 2] }), [1, 2]);
  assert.deepEqual(nodesOf([3]), [3]);
  assert.deepEqual(nodesOf(null), []);
  assert.equal(
    graphqlErrors({
      errors: [{ message: "Access denied" }, { message: "Bad field" }],
    }),
    "Access denied; Bad field"
  );
  assert.equal(graphqlErrors({ data: {} }), "");
  assert.equal(graphqlErrors(null), "");
});
