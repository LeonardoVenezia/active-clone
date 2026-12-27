import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apiKeyHeader,
  etsyError,
  hasEtsyCredentials,
  parseListing,
  parseListings,
  requireShopId,
} from "../../plugins/etsy/api";

test("el header de Etsy lleva keystring y shared secret juntos", () => {
  assert.equal(
    apiKeyHeader({ ETSY_KEYSTRING: "1aa2", ETSY_SHARED_SECRET: "secreto" }),
    "1aa2:secreto"
  );
  assert.equal(apiKeyHeader({}), ":");
});

test("las credenciales piden las dos piezas", () => {
  assert.equal(hasEtsyCredentials({ ETSY_KEYSTRING: "k" }), false);
  assert.equal(hasEtsyCredentials({ ETSY_SHARED_SECRET: "s" }), false);
  assert.equal(hasEtsyCredentials({ ETSY_KEYSTRING: "k", ETSY_SHARED_SECRET: "s" }), true);
});

test("el id de tienda tiene que ser numerico", () => {
  const ok = requireShopId("12345678");
  assert.ok("shopId" in ok);
  assert.equal(ok.shopId, "12345678");
  assert.match((requireShopId("") as { error: string }).error, /Falta el id/u);
  assert.match((requireShopId("mi-tienda") as { error: string }).error, /numero/u);
});

test("el error de Etsy se traduce desde las dos formas", () => {
  assert.equal(
    etsyError({ error: "invalid_token", error_description: "Token expired" }),
    "Token expired (invalid_token)"
  );
  assert.equal(
    etsyError({ error: "API key not found or not active, or incorrect shared secret for API key." }),
    "API key not found or not active, or incorrect shared secret for API key."
  );
  assert.equal(etsyError({ errors: [{ message: "Falta un campo" }] }), "Falta un campo");
  assert.equal(etsyError(null), "");
});

test("los precios se dividen por el divisor que manda Etsy", () => {
  const listing = parseListing({
    listing_id: 987,
    title: "Buzo tejido",
    state: "active",
    quantity: 4,
    url: "https://etsy.com/listing/987",
    price: { amount: 4599, divisor: 100, currency_code: "USD" },
  });
  assert.equal(listing.listingId, "987");
  assert.equal(listing.price, 45.99);
  assert.equal(listing.currency, "USD");
  assert.equal(listing.quantity, 4);
});

test("la lista de listings tolera vacio y basura", () => {
  const listings = parseListings({
    count: 2,
    results: [
      { listing_id: 1, title: "A", price: { amount: 1000, divisor: 100, currency_code: "USD" } },
      { listing_id: 2, title: "B", price: { amount: 2500, divisor: 100, currency_code: "EUR" } },
    ],
  });
  assert.equal(listings.length, 2);
  assert.equal(listings[1].price, 25);
  assert.deepEqual(parseListings({}), []);
  assert.deepEqual(parseListings(null), []);
  assert.equal(parseListing(null).listingId, "");
});
