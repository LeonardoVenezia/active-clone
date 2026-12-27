// SSRF: la salida de los pasos que arman la URL con datos del usuario no puede
// terminar en loopback, link-local ni en la metadata del cloud.

import assert from "node:assert/strict";
import test from "node:test";
import {
  BlockedOutboundUrlError,
  assertOutboundUrl,
  isBlockedHost,
} from "../../lib/net/outbound-url";

test("bloquea loopback, link-local y metadata", () => {
  const blocked = [
    "http://localhost:3000/api",
    "http://LOCALHOST./api",
    "http://127.0.0.1:8080",
    "http://127.9.9.9",
    "http://0.0.0.0",
    "http://169.254.169.254/latest/meta-data/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://metadata.goog/",
    "http://100.100.100.200/latest/meta-data/",
    "http://[::1]:9000",
    "http://[fd00:ec2::254]/",
    "http://[::ffff:127.0.0.1]/",
  ];
  for (const url of blocked) {
    assert.equal(isBlockedHost(new URL(url).hostname), true, url);
    assert.throws(() => assertOutboundUrl(url), BlockedOutboundUrlError, url);
  }
});

test("deja pasar las APIs de los proveedores y las redes internas legítimas", () => {
  const allowed = [
    "https://app.chatwoot.com/api/v1/profile",
    "https://api.nubefact.com/api/v1/abc",
    "http://192.168.1.10:3000/api",
    "https://10.0.0.5/prestashop/api",
    "https://mi-chatwoot.interno.empresa.com/api",
    "https://172.16.4.4/api",
  ];
  for (const url of allowed) {
    assert.equal(isBlockedHost(new URL(url).hostname), false, url);
    assert.equal(assertOutboundUrl(url).hostname, new URL(url).hostname);
  }
});

test("sólo http y https", () => {
  assert.throws(() => assertOutboundUrl("file:///etc/passwd"), BlockedOutboundUrlError);
  assert.throws(() => assertOutboundUrl("ftp://example.com"), BlockedOutboundUrlError);
  assert.throws(() => assertOutboundUrl("gopher://example.com"), BlockedOutboundUrlError);
});

test("una URL que no se puede parsear no sale", () => {
  assert.throws(() => assertOutboundUrl("no es una url"), BlockedOutboundUrlError);
  assert.throws(() => assertOutboundUrl(""), BlockedOutboundUrlError);
});
