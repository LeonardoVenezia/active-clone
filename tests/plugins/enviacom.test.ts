import assert from "node:assert/strict";
import { test } from "node:test";
import {
  baseUrl,
  buildAddress,
  buildPackage,
  ENVIA_PROD,
  ENVIA_TEST,
  enviaError,
  parseLabels,
  parseRates,
  parseTracking,
  validateAddress,
} from "../../plugins/enviacom/api";

test("el entorno elige el host", () => {
  assert.equal(baseUrl("test"), ENVIA_TEST);
  assert.equal(baseUrl("TEST"), ENVIA_TEST);
  assert.equal(baseUrl("production"), ENVIA_PROD);
  assert.equal(baseUrl(undefined), ENVIA_PROD);
});

test("la direccion se arma y se valida", () => {
  const address = buildAddress({
    name: "Ana",
    phone: "5511111111",
    street: "Insurgentes Sur",
    number: "456",
    city: "Ciudad de Mexico",
    state: "cx",
    country: "mx",
    postalCode: "03100",
  });
  assert.equal(address.country, "MX");
  assert.equal(address.state, "CX");
  assert.equal(validateAddress(address), null);
  assert.match(String(validateAddress({ ...address, phone: "" })), /telefono/);
  assert.match(String(validateAddress({ ...address, country: "MEX" })), /dos letras/);
  assert.match(String(validateAddress({ ...address, postalCode: "" })), /codigo postal/);
});

test("el paquete se arma con medidas en cm y peso en kg", () => {
  const pkg = buildPackage({
    content: "Remeras",
    amount: "2",
    declaredValue: "1200",
    weight: "2.5",
    length: "30",
    width: "20",
    height: "10",
  });
  assert.deepEqual(pkg, {
    type: "box",
    content: "Remeras",
    amount: 2,
    declaredValue: 1200,
    weight: 2.5,
    weightUnit: "KG",
    lengthUnit: "CM",
    dimensions: { length: 30, width: 20, height: 10 },
  });
});

test("un paquete sin peso o sin medidas devuelve null", () => {
  for (const payload of [
    { weight: "0", length: "30", width: "20", height: "10" },
    { weight: "2", length: "0", width: "20", height: "10" },
    { weight: "abc", length: "30", width: "20", height: "10" },
    {},
  ]) {
    assert.equal(buildPackage(payload), null);
  }
});

test("el error viene en el cuerpo y se traduce", () => {
  assert.equal(
    enviaError({
      meta: "error",
      error: { code: 1125, description: "Invalid Option", message: "No hay cobertura" },
    }),
    "No hay cobertura (codigo 1125)"
  );
  assert.equal(enviaError({ meta: "rate", data: [] }), "");
  assert.equal(enviaError(null), "");
  assert.equal(enviaError({ meta: "error" }), "Envia respondio con un error sin detalle");
});

test("las cotizaciones se normalizan", () => {
  const rates = parseRates({
    meta: "rate",
    data: [
      {
        carrier: "dhl",
        service: "ground",
        serviceDescription: "DHL Economy",
        deliveryEstimate: "3-5 business days",
        totalPrice: "185.20",
        currency: "MXN",
      },
    ],
  });
  assert.equal(rates[0].totalPrice, 185.2);
  assert.equal(rates[0].service, "ground");
  assert.deepEqual(parseRates(null), []);
  assert.deepEqual(parseRates({ meta: "rate" }), []);
});

test("las guias y el rastreo se normalizan", () => {
  const labels = parseLabels({
    meta: "generate",
    data: [{ carrier: "dhl", service: "ground", trackingNumber: "7000000001", label: "https://x/1.pdf" }],
  });
  assert.equal(labels[0].trackingNumber, "7000000001");
  assert.equal(labels[0].label, "https://x/1.pdf");

  const tracking = parseTracking({
    meta: "generaltrack",
    data: [
      {
        trackingNumber: "7000000001",
        carrier: "dhl",
        status: "Shipped",
        estimatedDelivery: "2026-11-19 20:00:00",
        eventHistory: [{ event: "Picked up", location: "Monterrey, NL, MX", date: "2026-11-17" }],
      },
    ],
  });
  assert.equal(tracking[0].status, "Shipped");
  assert.equal(tracking[0].events[0].event, "Picked up");
  assert.deepEqual(parseTracking(null), []);
  assert.deepEqual(parseLabels(undefined), []);
});
