import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_REVISION,
  eventBody,
  normalizeEmail,
  parseProfile,
  profileBody,
  revision,
} from "../../plugins/klaviyo/api";

test("la revision cae en el default si no tiene forma de fecha", () => {
  assert.equal(revision("2025-01-15"), "2025-01-15");
  assert.equal(revision(""), DEFAULT_REVISION);
  assert.equal(revision("2025-1-15"), DEFAULT_REVISION);
  assert.equal(revision(undefined), DEFAULT_REVISION);
});

test("el email se normaliza y se valida", () => {
  assert.equal(normalizeEmail(" ANA@Correo.COM "), "ana@correo.com");
  for (const value of [undefined, "", "ana", "ana@correo"]) {
    assert.equal(normalizeEmail(value), null);
  }
});

test("el cuerpo del perfil tiene la forma JSON:API", () => {
  assert.deepEqual(profileBody("ana@correo.com", "Ana", "", null), {
    data: {
      type: "profile",
      attributes: { email: "ana@correo.com", first_name: "Ana" },
    },
  });
  assert.deepEqual(
    profileBody("ana@correo.com", undefined, undefined, { ciudad: "Rosario" }),
    {
      data: {
        type: "profile",
        attributes: {
          email: "ana@correo.com",
          properties: { ciudad: "Rosario" },
        },
      },
    }
  );
});

test("el cuerpo del evento referencia metrica y perfil", () => {
  const body = eventBody("Pedido creado", "ana@correo.com", { total: 19_900 });
  assert.equal(body.data.type, "event");
  assert.equal(
    body.data.attributes.metric.data.attributes.name,
    "Pedido creado"
  );
  assert.equal(
    body.data.attributes.profile.data.attributes.email,
    "ana@correo.com"
  );
});

test("el perfil se normaliza y tolera payloads raros", () => {
  const profile = parseProfile({
    data: {
      id: "p1",
      attributes: { email: "ana@correo.com", first_name: "Ana" },
    },
  });
  assert.equal(profile.id, "p1");
  assert.equal(profile.firstName, "Ana");
  assert.deepEqual(parseProfile(null), {
    id: "",
    email: "",
    firstName: "",
    lastName: "",
    phone: "",
  });
});
