import assert from "node:assert/strict";
import { test } from "node:test";
import {
  apiBase,
  chunkTexts,
  DEEPL_FREE_API,
  DEEPL_PRO_API,
  normalizeLang,
  parseTranslations,
} from "../../plugins/deepl/api";

test("la clave free usa el host de la API free", () => {
  assert.equal(apiBase("abc:fx"), DEEPL_FREE_API);
  assert.equal(apiBase("abc"), DEEPL_PRO_API);
  assert.equal(apiBase(undefined), DEEPL_PRO_API);
});

test("el idioma se normaliza a mayusculas y se valida", () => {
  assert.equal(normalizeLang("es"), "ES");
  assert.equal(normalizeLang("pt-br"), "PT-BR");
  for (const value of [undefined, "", "espanol", "E", "ES-AR-1"]) {
    assert.equal(normalizeLang(value), null);
  }
});

test("las traducciones se normalizan y toleran payloads raros", () => {
  assert.deepEqual(
    parseTranslations({
      translations: [{ detected_source_language: "ES", text: "Hello" }],
    }),
    [{ detectedSource: "ES", text: "Hello" }]
  );
  assert.deepEqual(parseTranslations(null), []);
  assert.deepEqual(parseTranslations({ translations: [{}] }), [
    { detectedSource: "", text: "" },
  ]);
});

test("los textos se parten en tandas de 50", () => {
  assert.deepEqual(
    chunkTexts(Array.from({ length: 120 }, (_, i) => `t${i}`)).map(
      (c) => c.length
    ),
    [50, 50, 20]
  );
  assert.deepEqual(chunkTexts([]), []);
});
