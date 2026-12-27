import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authHeader,
  base64,
  normalizeSiteUrl,
  parsePost,
  stripHtml,
} from "../../plugins/wordpress/api";

test("la URL del sitio se normaliza con esquema y sin barra final", () => {
  assert.equal(normalizeSiteUrl("mitienda.com"), "https://mitienda.com");
  assert.equal(normalizeSiteUrl("http://mitienda.com/"), "http://mitienda.com");
  assert.equal(
    normalizeSiteUrl("https://mitienda.com/blog/"),
    "https://mitienda.com/blog"
  );
  assert.equal(normalizeSiteUrl("  mitienda.com  "), "https://mitienda.com");
});

test("una URL invalida devuelve null en vez de romper", () => {
  for (const value of [
    undefined,
    "",
    "   ",
    "https://",
    "sin punto",
    "http://localhost",
  ]) {
    assert.equal(normalizeSiteUrl(value), null);
  }
});

test("el base64 sale sin Buffer", () => {
  assert.equal(base64("ana:secreto"), "YW5hOnNlY3JldG8=");
  assert.equal(base64(""), "");
  assert.equal(base64("ñandú"), "w7FhbmTDug==");
});

test("el header Basic ignora los espacios de la contrasena de aplicacion", () => {
  assert.equal(
    authHeader("ana", "abcd EFGH 1234 ijkl"),
    `Basic ${base64("ana:abcdEFGH1234ijkl")}`
  );
  assert.equal(authHeader("ana", ""), `Basic ${base64("ana:")}`);
});

test("el post se normaliza con el titulo sin HTML", () => {
  const post = parsePost({
    id: 42,
    title: { rendered: "Ofertas &amp; <b>descuentos</b>" },
    link: "https://mitienda.com/ofertas",
    status: "publish",
    date: "2026-12-27T18:00:00",
  });
  assert.deepEqual(post, {
    id: 42,
    title: "Ofertas & descuentos",
    link: "https://mitienda.com/ofertas",
    status: "publish",
    date: "2026-12-27T18:00:00",
  });
});

test("un post invalido devuelve campos vacios", () => {
  for (const payload of [null, undefined, "texto", 42, {}]) {
    assert.deepEqual(parsePost(payload), {
      id: 0,
      title: "",
      link: "",
      status: "",
      date: "",
    });
  }
});

test("el HTML del titulo se limpia y las entidades se resuelven", () => {
  assert.equal(stripHtml("<p>Hola&nbsp;mundo</p>"), "Hola mundo");
  assert.equal(
    stripHtml("&lt;tag&gt; &quot;x&quot; &#39;y&#39;"),
    `<tag> "x" 'y'`
  );
});
