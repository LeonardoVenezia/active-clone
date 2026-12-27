// Redacción por valor: el secreto de una conexión se tapa aunque viaje dentro de
// un texto. El caso concreto es Nubefact, que lleva el token en la RUTA.

import assert from "node:assert/strict";
import test from "node:test";
import {
  credentialValuesFor,
  forgetCredentialValues,
  rememberCredentialValues,
  scrubCredentialValues,
  scrubForIntegration,
} from "../../lib/steps/credential-scrub";

const TOKEN = "nubefact-token-8f3c1d9a";
const RUTA = `https://api.nubefact.com/api/v1/${TOKEN}`;

test("tapa el token cuando viene dentro de la URL de la conexión", () => {
  forgetCredentialValues();
  rememberCredentialValues("int_1", { NUBEFACT_RUTA: RUTA, NUBEFACT_TOKEN: TOKEN });

  const message = `Nubefact rechazó el pedido a ${RUTA} (HTTP 422)`;
  const clean = scrubForIntegration(message, "int_1");

  assert.equal(clean.includes(TOKEN), false);
  assert.match(clean, /\[REDACTED\]/);
});

test("tapa el valor en base64 y urlencoded, no sólo tal cual", () => {
  forgetCredentialValues();
  rememberCredentialValues("int_2", { CHATWOOT_API_TOKEN: TOKEN });

  const base64 = Buffer.from(TOKEN).toString("base64");
  const encoded = encodeURIComponent(TOKEN);
  const clean = scrubForIntegration({ a: TOKEN, b: base64, c: encoded }, "int_2") as {
    a: string;
    b: string;
    c: string;
  };

  assert.equal(clean.a.includes(TOKEN), false);
  assert.equal(clean.b.includes(base64), false);
  assert.equal(clean.c.includes(encoded), false);
});

test("no toca los datos que no son secretos de esa conexión", () => {
  forgetCredentialValues();
  rememberCredentialValues("int_3", {
    CHATWOOT_BASE_URL: "https://soporte.empresa.com",
    CHATWOOT_ACCOUNT_ID: "42",
    PRESTASHOP_STORE_URL: "https://tienda.empresa.com",
  });

  // La URL base y el id de cuenta se leen del usuario pero no son secretos:
  // scrubbearlos dejaría los mensajes de error ilegibles.
  assert.deepEqual(credentialValuesFor("int_3"), []);
  const message = "No se pudo hablar con https://soporte.empresa.com (cuenta 42)";
  assert.equal(scrubForIntegration(message, "int_3"), message);
});

test("una conexión no tapa los secretos de otra", () => {
  forgetCredentialValues();
  rememberCredentialValues("int_4", { CULQI_PRIVATE_KEY: TOKEN });

  assert.equal(scrubForIntegration(TOKEN, "int_5"), TOKEN);
  assert.equal(scrubForIntegration(TOKEN, "int_4").includes(TOKEN), false);
});

test("valores cortos no se scrubean", () => {
  forgetCredentialValues();
  rememberCredentialValues("int_6", { PAYU_ENVIRONMENT: "production" });

  assert.deepEqual(credentialValuesFor("int_6"), []);
  assert.equal(scrubCredentialValues("produccion", []), "produccion");
});

test("sin secretos devuelve el mismo valor", () => {
  const payload = { error: "algo falló", status: 500 };
  assert.equal(scrubCredentialValues(payload, []), payload);
});
