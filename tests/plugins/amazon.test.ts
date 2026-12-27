import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import {
  amazonError,
  buildInventoryQuery,
  buildOrdersQuery,
  canonicalQueryString,
  encodeRfc3986,
  hasAmazonCredentials,
  normalizeIsoDate,
  parseInventory,
  parseOrder,
  parseOrderItems,
  parseOrders,
  resolveRegion,
  signRequest,
} from "../../plugins/amazon/api";

/** Implementacion de referencia con node:crypto, independiente de la del plugin. */
function referenceSignature(params: {
  method: string;
  path: string;
  query: string;
  host: string;
  region: string;
  accessKeyId: string;
  secretKey: string;
  amzdate: string;
  payload: string;
}): string {
  const datestamp = params.amzdate.slice(0, 8);
  const canonicalRequest = [
    params.method,
    params.path,
    params.query,
    `host:${params.host}\nx-amz-date:${params.amzdate}\n`,
    "host;x-amz-date",
    createHash("sha256").update(params.payload).digest("hex"),
  ].join("\n");
  const scope = `${datestamp}/${params.region}/execute-api/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    params.amzdate,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const sign = (key: Buffer | string, msg: string) =>
    createHmac("sha256", key).update(msg, "utf8").digest();
  const kDate = sign(`AWS4${params.secretKey}`, datestamp);
  const kRegion = sign(kDate, params.region);
  const kService = sign(kRegion, "execute-api");
  const kSigning = sign(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");
  return `AWS4-HMAC-SHA256 Credential=${params.accessKeyId}/${scope}, SignedHeaders=host;x-amz-date, Signature=${signature}`;
}

test("la firma SigV4 coincide con la implementacion de referencia", async () => {
  const at = new Date("2026-12-27T23:45:00.000Z");
  const query = { MarketplaceIds: "ATVPDKIKX0DER", CreatedAfter: "2026-12-01T00:00:00Z" };
  const signed = await signRequest({
    method: "GET",
    path: "/orders/v0/orders",
    query,
    host: "sellingpartnerapi-na.amazon.com",
    region: "us-east-1",
    accessKeyId: "AKIAEXAMPLE",
    secretKey: "secreto",
    at,
  });
  const expected = referenceSignature({
    method: "GET",
    path: "/orders/v0/orders",
    query: canonicalQueryString(query),
    host: "sellingpartnerapi-na.amazon.com",
    region: "us-east-1",
    accessKeyId: "AKIAEXAMPLE",
    secretKey: "secreto",
    amzdate: "20261227T234500Z",
    payload: "",
  });
  assert.equal(signed.amzdate, "20261227T234500Z");
  assert.equal(signed.authorization, expected);
});

test("el query canonico ordena y escapa como pide AWS", () => {
  assert.equal(encodeRfc3986("a b!(x)*'"), "a%20b%21%28x%29%2A%27");
  assert.equal(
    canonicalQueryString({ Zebra: "2", Alpha: "1 2", Middle: "a/b" }),
    "Alpha=1%202&Middle=a%2Fb&Zebra=2"
  );
});

test("la region sale de na por defecto y respeta eu y fe", () => {
  assert.equal(resolveRegion(undefined), "na");
  assert.equal(resolveRegion(" "), "na");
  assert.equal(resolveRegion("EU"), "eu");
  assert.equal(resolveRegion("fe"), "fe");
  assert.equal(resolveRegion("otra"), "na");
});

test("las credenciales piden las cinco piezas", () => {
  const base = {
    AMAZON_REFRESH_TOKEN: "r",
    AMAZON_LWA_CLIENT_ID: "i",
    AMAZON_LWA_CLIENT_SECRET: "s",
    AMAZON_AWS_ACCESS_KEY: "a",
    AMAZON_AWS_SECRET_KEY: "k",
  };
  assert.equal(hasAmazonCredentials(base), true);
  assert.equal(hasAmazonCredentials({ ...base, AMAZON_AWS_SECRET_KEY: undefined }), false);
  assert.equal(hasAmazonCredentials({}), false);
});

test("las fechas se normalizan a ISO 8601 y lo invalido se rechaza", () => {
  assert.equal(normalizeIsoDate("2026-12-01"), "2026-12-01T00:00:00Z");
  assert.equal(normalizeIsoDate("2026-12-01T10:00:00Z"), "2026-12-01T10:00:00Z");
  assert.equal(normalizeIsoDate("01/12/2026"), null);
  assert.equal(normalizeIsoDate(""), null);

  const ok = buildOrdersQuery({ marketplaceIds: "ATVPDKIKX0DER", createdAfter: "2026-12-01" });
  assert.ok("query" in ok);
  assert.equal(ok.query.CreatedAfter, "2026-12-01T00:00:00Z");
  assert.equal(ok.query.MarketplaceIds, "ATVPDKIKX0DER");
  assert.match((buildOrdersQuery({}) as { error: string }).error, /marketplace/u);
  assert.match(
    (buildOrdersQuery({ marketplaceIds: "X", createdAfter: "ayer" }) as { error: string }).error,
    /ISO 8601/u
  );
  const capped = buildOrdersQuery({ marketplaceIds: "X", maxResults: "500" });
  assert.ok("query" in capped);
  assert.equal(capped.query.MaxResultsPerPage, "100");
});

test("el stock pide marketplace y acepta skus", () => {
  const ok = buildInventoryQuery({ marketplaceId: "ATVPDKIKX0DER", skus: "A,B" });
  assert.ok("query" in ok);
  assert.equal(ok.query.granularityId, "ATVPDKIKX0DER");
  assert.equal(ok.query.sellerSkus, "A,B");
  assert.match((buildInventoryQuery({}) as { error: string }).error, /marketplace/u);
});

test("los pedidos, el detalle, los items y el stock se normalizan", () => {
  const orders = parseOrders({
    payload: {
      Orders: [
        {
          AmazonOrderId: "123-4567890-1234567",
          OrderStatus: "Unshipped",
          PurchaseDate: "2026-12-26T10:00:00Z",
          OrderTotal: { Amount: "199.90", CurrencyCode: "USD" },
          MarketplaceId: "ATVPDKIKX0DER",
          NumberOfItemsShipped: 0,
          NumberOfItemsUnshipped: 2,
        },
      ],
    },
  });
  assert.equal(orders[0].orderTotal, 199.9);
  assert.equal(orders[0].itemsUnshipped, 2);
  assert.equal(parseOrders(null).length, 0);

  const single = parseOrder({ payload: { AmazonOrderId: "1-2-3", OrderStatus: "Shipped" } });
  assert.equal(single.amazonOrderId, "1-2-3");
  assert.equal(parseOrder(null).amazonOrderId, "");

  const items = parseOrderItems({
    payload: {
      OrderItems: [
        { ASIN: "B00X", SellerSKU: "SKU-1", Title: "Buzo", QuantityOrdered: 2, ItemPrice: { Amount: "100.00", CurrencyCode: "USD" } },
      ],
    },
  });
  assert.equal(items[0].quantity, 2);
  assert.equal(items[0].price, 100);
  assert.deepEqual(parseOrderItems({}), []);

  const inventory = parseInventory({
    payload: {
      inventorySummaries: [
        { asin: "B00X", sellerSku: "SKU-1", productName: "Buzo", totalQuantity: 30, inventoryDetails: { fulfillableQuantity: 12, inboundWorkingQuantity: 8 } },
      ],
    },
  });
  assert.equal(inventory[0].fulfillable, 12);
  assert.equal(inventory[0].inbound, 8);
  assert.deepEqual(parseInventory(null), []);
});

test("el error de Amazon se traduce", () => {
  const raw = {
    errors: [
      {
        code: "Unauthorized",
        message: "Access to requested resource is denied.",
        details: "Access token is missing in the request header.",
      },
    ],
  };
  assert.match(amazonError(raw), /Access token is missing/u);
  assert.match(amazonError(raw), /Unauthorized/u);
  assert.equal(amazonError({}), "");
  assert.equal(amazonError(null), "");
});
