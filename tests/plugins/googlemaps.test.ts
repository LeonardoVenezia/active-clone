import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseDistance,
  parseGeocode,
  statusMessage,
} from "../../plugins/googlemaps/api";

test("el geocode sale normalizado con sus componentes", () => {
  const result = parseGeocode({
    status: "OK",
    results: [
      {
        formatted_address: "Av. Corrientes 1234, C1043 CABA, Argentina",
        geometry: { location: { lat: -34.6037, lng: -58.3816 } },
        address_components: [
          { long_name: "Buenos Aires", types: ["locality"] },
          {
            long_name: "Ciudad Autonoma de Buenos Aires",
            types: ["administrative_area_level_1"],
          },
          { long_name: "C1043", types: ["postal_code"] },
          { long_name: "Argentina", types: ["country"] },
        ],
      },
    ],
  });
  assert.equal(result.lat, -34.6037);
  assert.equal(result.city, "Buenos Aires");
  assert.equal(result.province, "Ciudad Autonoma de Buenos Aires");
  assert.equal(result.postalCode, "C1043");
  assert.equal(result.country, "Argentina");
});

test("un geocode invalido devuelve campos vacios", () => {
  for (const payload of [null, undefined, "texto", {}, { results: [] }]) {
    const result = parseGeocode(payload);
    assert.equal(result.formattedAddress, "");
    assert.equal(result.lat, null);
    assert.equal(result.city, "");
  }
});

test("la distancia sale en metros y segundos", () => {
  const result = parseDistance({
    status: "OK",
    origin_addresses: ["Av. Corrientes 1234"],
    destination_addresses: ["Av. Santa Fe 5678"],
    rows: [
      { elements: [{ distance: { value: 4200 }, duration: { value: 900 } }] },
    ],
  });
  assert.equal(result.meters, 4200);
  assert.equal(result.durationSeconds, 900);
  assert.equal(result.from, "Av. Corrientes 1234");
  assert.deepEqual(parseDistance(null), {
    meters: null,
    durationSeconds: null,
    from: "",
    to: "",
  });
});

test("los status de Google se traducen a algo legible", () => {
  assert.equal(statusMessage("OK"), "");
  assert.match(statusMessage("ZERO_RESULTS"), /no encontro/);
  assert.match(statusMessage("REQUEST_DENIED"), /API key/);
  assert.match(statusMessage("OVER_QUERY_LIMIT"), /cuota/);
  assert.equal(statusMessage(""), "Google no respondio");
});
