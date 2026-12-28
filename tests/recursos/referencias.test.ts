// Contratos de las referencias por id (lib/recursos/referencias.ts): un nodo
// puede apuntar a una base por id, seguir usando el nombre de siempre, o no
// elegir nada; y el acceso a una página publicada se decide cerrado por defecto.

import assert from "node:assert/strict";
import test from "node:test";
import {
  accessFrom,
  baseRefFromConfig,
  decideAccess,
  frontendIdFromConfig,
  isValidSlug,
  slugFor,
} from "../../lib/recursos/referencias";

test("un nodo con baseId se resuelve por id", () => {
  const ref = baseRefFromConfig({ baseId: "abc123def456ghi789j" });
  assert.equal(ref.ok, true);
  assert.deepEqual(ref, { ok: true, baseId: "abc123def456ghi789j" });
});

test("un nodo viejo sigue resolviendo por nombre", () => {
  const ref = baseRefFromConfig({ collection: "productos" });
  assert.deepEqual(ref, { ok: true, collection: "productos" });
});

test("con id y nombre manda el id", () => {
  const ref = baseRefFromConfig({
    baseId: "abc123def456ghi789j",
    collection: "productos",
  });
  assert.equal(ref.ok, true);
  assert.equal(ref.ok && ref.baseId, "abc123def456ghi789j");
});

test("un nodo sin referencia no es un error", () => {
  assert.deepEqual(baseRefFromConfig({}), { ok: true });
  assert.deepEqual(baseRefFromConfig(undefined), { ok: true });
});

test("un nombre de colección inválido se rechaza", () => {
  const ref = baseRefFromConfig({ collection: "Productos Ventas" });
  assert.equal(ref.ok, false);
});

test("el frontendId se lee de la config del nodo Frontend", () => {
  assert.equal(
    frontendIdFromConfig({ frontendId: "abc123def456ghi789j" }),
    "abc123def456ghi789j"
  );
  assert.equal(frontendIdFromConfig({}), undefined);
  assert.equal(frontendIdFromConfig({ frontendId: "no vale!" }), undefined);
});

test("el slug sale del nombre y no se puede adivinar", () => {
  assert.equal(
    slugFor("Panel de Ventas", "AbC123xyz"),
    "panel-de-ventas-abc123"
  );
  assert.equal(slugFor("Reposición", "zz99"), "reposicion-zz99");
  assert.equal(slugFor("   ", "k3f9x2"), "pagina-k3f9x2");
  assert.equal(isValidSlug("panel-de-ventas-abc123"), true);
  assert.equal(isValidSlug("Panel de ventas"), false);
  assert.equal(isValidSlug(""), false);
});

test("el modo de acceso desconocido cae en el más cerrado", () => {
  assert.equal(accessFrom("publico"), "publico");
  assert.equal(accessFrom("clave"), "clave");
  assert.equal(accessFrom("cualquiera"), "miembros");
  assert.equal(accessFrom(undefined), "miembros");
});

test("una página despublicada no se muestra a nadie", () => {
  const decision = decideAccess({
    access: "publico",
    published: false,
    signedIn: true,
    member: true,
    claveOk: true,
  });
  assert.deepEqual(decision, { ok: false, pantalla: "no-publicada" });
});

test("público entra sin sesión", () => {
  const decision = decideAccess({
    access: "publico",
    published: true,
    signedIn: false,
    member: false,
    claveOk: false,
  });
  assert.deepEqual(decision, { ok: true });
});

test("con clave, sin clave válida se pide la clave", () => {
  assert.deepEqual(
    decideAccess({
      access: "clave",
      published: true,
      signedIn: true,
      member: true,
      claveOk: false,
    }),
    { ok: false, pantalla: "clave" }
  );
  assert.deepEqual(
    decideAccess({
      access: "clave",
      published: true,
      signedIn: false,
      member: false,
      claveOk: true,
    }),
    { ok: true }
  );
});

test("sólo miembros pide sesión y después membresía", () => {
  assert.deepEqual(
    decideAccess({
      access: "miembros",
      published: true,
      signedIn: false,
      member: false,
      claveOk: true,
    }),
    { ok: false, pantalla: "sesion" }
  );
  assert.deepEqual(
    decideAccess({
      access: "miembros",
      published: true,
      signedIn: true,
      member: false,
      claveOk: true,
    }),
    { ok: false, pantalla: "miembro" }
  );
  assert.deepEqual(
    decideAccess({
      access: "miembros",
      published: true,
      signedIn: true,
      member: true,
      claveOk: false,
    }),
    { ok: true }
  );
});
