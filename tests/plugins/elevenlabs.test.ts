import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bytesToBase64,
  DEFAULT_MODEL,
  parseVoices,
  splitText,
} from "../../plugins/elevenlabs/api";

test("el texto corto pasa entero", () => {
  assert.deepEqual(splitText("Hola mundo."), ["Hola mundo."]);
  assert.deepEqual(splitText(""), []);
  assert.deepEqual(splitText("   "), []);
});

test("el texto largo se corta por oracion sin pasar el maximo", () => {
  const parts = splitText("Uno. Dos. Tres. Cuatro.", 12);
  assert.deepEqual(parts, ["Uno. Dos.", "Tres.", "Cuatro."]);
  for (const part of parts) {
    assert.ok(part.length <= 12);
  }
});

test("una oracion mas larga que el maximo se parte en pedazos", () => {
  const parts = splitText("a".repeat(25), 10);
  assert.deepEqual(
    parts.map((p) => p.length),
    [10, 10, 5]
  );
});

test("los bytes se pasan a base64 sin Buffer", () => {
  const bytes = new Uint8Array([104, 111, 108, 97]) as Uint8Array<ArrayBuffer>;
  assert.equal(bytesToBase64(bytes), "aG9sYQ==");
  assert.equal(
    bytesToBase64(new Uint8Array([]) as Uint8Array<ArrayBuffer>),
    ""
  );
});

test("las voces se normalizan y toleran payloads raros", () => {
  assert.deepEqual(parseVoices({ voices: [{ voice_id: "v1", name: "Ana" }] }), [
    { id: "v1", name: "Ana", category: "" },
  ]);
  assert.deepEqual(parseVoices(null), []);
  assert.equal(DEFAULT_MODEL, "eleven_multilingual_v2");
});
