import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkBlocks } from "../../plugins/notion/api";
import {
  blocksToPlainText,
  pageRowToPlain,
  parseJsonArray,
  parseJsonObject,
  parseNotionId,
  propertyToPlainValue,
  richTextToPlainText,
  textToBlocks,
  titleProperty,
} from "../../plugins/notion/text";

test("el rich text se aplana a texto", () => {
  assert.equal(
    richTextToPlainText([
      { type: "text", text: { content: "Hola " } },
      { type: "text", text: { content: "Ana" } },
    ]),
    "Hola Ana"
  );
  assert.equal(richTextToPlainText(undefined), "");
  assert.equal(richTextToPlainText("no es una lista"), "");
});

test("los bloques salen como texto plano, uno por linea", () => {
  const blocks = [
    {
      type: "paragraph",
      paragraph: { rich_text: [{ text: { content: "Primero" } }] },
    },
    {
      type: "heading_2",
      heading_2: { rich_text: [{ text: { content: "Titulo" } }] },
    },
    { type: "divider", divider: {} },
    { type: "child_page", child_page: { title: "Subpagina" } },
  ];
  assert.equal(blocksToPlainText(blocks), "Primero\nTitulo\nSubpagina");
  assert.equal(blocksToPlainText({}), "");
  assert.equal(blocksToPlainText(null), "");
});

test("un JSON invalido devuelve null en vez de romper", () => {
  assert.equal(parseJsonObject("{"), null);
  assert.equal(parseJsonObject("[1,2]"), null);
  assert.equal(parseJsonObject(""), null);
  assert.deepEqual(parseJsonObject('{"a":1}'), { a: 1 });
  assert.equal(parseJsonArray('{"a":1}'), null);
  assert.deepEqual(parseJsonArray("[1,2]"), [1, 2]);
});

test("el ID se acepta pelado, con guiones o como URL", () => {
  const hex = "0123456789abcdef0123456789abcdef";
  const dashed = "01234567-89ab-cdef-0123-456789abcdef";
  assert.equal(parseNotionId(hex), dashed);
  assert.equal(parseNotionId(dashed), dashed);
  assert.equal(
    parseNotionId(`https://www.notion.so/leo/Politicas-${hex}?pvs=4`),
    dashed
  );
  assert.equal(parseNotionId("Politicas"), null);
  assert.equal(parseNotionId(undefined), null);
});

test("las propiedades se vuelven legibles segun su tipo", () => {
  assert.equal(
    propertyToPlainValue({ type: "number", number: 19_900 }),
    "19900"
  );
  assert.equal(
    propertyToPlainValue({ type: "select", select: { name: "Pagado" } }),
    "Pagado"
  );
  assert.equal(
    propertyToPlainValue({
      type: "multi_select",
      multi_select: [{ name: "mayorista" }, { name: "caba" }],
    }),
    "mayorista, caba"
  );
  assert.equal(
    propertyToPlainValue({ type: "checkbox", checkbox: true }),
    "si"
  );
  assert.equal(
    propertyToPlainValue({ type: "url", url: "https://x.dev" }),
    "https://x.dev"
  );
  assert.equal(
    propertyToPlainValue({ type: "formula", formula: { number: 3 } }),
    "3"
  );
  assert.equal(propertyToPlainValue(null), "");
  assert.equal(propertyToPlainValue({ type: "relation" }), "");
});

test("una fila de base de datos sale con titulo y propiedades", () => {
  const row = pageRowToPlain({
    id: "abc",
    url: "https://notion.so/abc",
    properties: {
      Nombre: { type: "title", title: [{ text: { content: "Pedido 12" } }] },
      Total: { type: "number", number: 45_000 },
      Estado: { type: "select", select: { name: "Nuevo" } },
    },
  });
  assert.equal(row.id, "abc");
  assert.equal(row.title, "Pedido 12");
  assert.deepEqual(row.properties, {
    Nombre: "Pedido 12",
    Total: "45000",
    Estado: "Nuevo",
  });
  assert.deepEqual(pageRowToPlain(null), {
    id: "",
    url: "",
    title: "",
    properties: {},
  });
});

test("el texto se parte en parrafos y las lineas vacias se descartan", () => {
  const blocks = textToBlocks("uno\n\ndos\n") as Array<{
    paragraph: { rich_text: Array<{ text: { content: string } }> };
  }>;
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].paragraph.rich_text[0].text.content, "uno");
  assert.equal(textToBlocks("").length, 0);
});

test("los bloques se mandan en tandas de 100", () => {
  const chunks = chunkBlocks(Array.from({ length: 250 }, (_, i) => i));
  assert.deepEqual(
    chunks.map((chunk) => chunk.length),
    [100, 100, 50]
  );
  assert.deepEqual(chunkBlocks([]), []);
});

test("la propiedad titulo tiene la forma que espera la API", () => {
  assert.deepEqual(titleProperty("Hola"), {
    title: [{ type: "text", text: { content: "Hola" } }],
  });
});
