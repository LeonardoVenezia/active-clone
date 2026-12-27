import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildInsertRequest,
  buildReplaceRequest,
  documentEndIndex,
  documentTitle,
  documentToPlainText,
  parseDocumentId,
} from "../../plugins/google/docs-text";

const document = {
  title: "Politicas de cambio",
  body: {
    content: [
      { sectionBreak: {}, endIndex: 1 },
      {
        paragraph: {
          elements: [{ textRun: { content: "Cambios hasta 30 dias.\n" } }],
          endIndex: 24,
        },
      },
      {
        paragraph: {
          elements: [
            { textRun: { content: "Con etiqueta " } },
            { textRun: { content: "sin uso.\n" } },
          ],
          endIndex: 47,
        },
      },
      {
        table: {
          tableRows: [
            {
              tableCells: [
                {
                  content: [
                    {
                      paragraph: {
                        elements: [{ textRun: { content: "Talle\n" } }],
                      },
                    },
                  ],
                },
                {
                  content: [
                    {
                      paragraph: {
                        elements: [{ textRun: { content: "Precio\n" } }],
                      },
                    },
                  ],
                },
              ],
            },
            {
              tableCells: [
                {
                  content: [
                    {
                      paragraph: {
                        elements: [{ textRun: { content: "M\n" } }],
                      },
                    },
                  ],
                },
                {
                  content: [
                    {
                      paragraph: {
                        elements: [{ textRun: { content: "19900\n" } }],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        endIndex: 90,
      },
    ],
  },
};

test("el documento sale como texto plano con parrafos y tablas", () => {
  const text = documentToPlainText(document);
  assert.equal(
    text,
    "Cambios hasta 30 dias.\nCon etiqueta sin uso.\nTalle\tPrecio\nM\t19900\n"
  );
});

test("un payload invalido devuelve vacio y no rompe", () => {
  for (const payload of [
    undefined,
    null,
    "",
    0,
    [],
    {},
    { body: {} },
    { body: null },
  ]) {
    assert.equal(documentToPlainText(payload), "");
  }
});

test("un documento sin texto devuelve vacio", () => {
  assert.equal(
    documentToPlainText({ body: { content: [{ sectionBreak: {} }] } }),
    ""
  );
});

test("el indice final sale del ultimo elemento del cuerpo", () => {
  assert.equal(documentEndIndex(document), 89);
  assert.equal(documentEndIndex({ body: { content: [] } }), null);
  assert.equal(documentEndIndex({}), null);
  assert.equal(
    documentEndIndex({ body: { content: [{ endIndex: 1 }] } }),
    null
  );
});

test("el titulo sale del documento y si falta queda vacio", () => {
  assert.equal(documentTitle(document), "Politicas de cambio");
  assert.equal(documentTitle({}), "");
  assert.equal(documentTitle(null), "");
});

test("el ID se acepta pelado o como URL", () => {
  const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
  assert.equal(parseDocumentId(id), id);
  assert.equal(
    parseDocumentId(`https://docs.google.com/document/d/${id}/edit?tab=t.0`),
    id
  );
  assert.equal(parseDocumentId(`  ${id}  `), id);
});

test("un ID invalido devuelve null", () => {
  for (const payload of [
    undefined,
    "",
    "   ",
    "corto",
    "https://docs.google.com/document/d/",
    "con espacios",
  ]) {
    assert.equal(parseDocumentId(payload), null);
  }
});

test("los requests del batchUpdate tienen la forma que espera la API", () => {
  assert.deepEqual(buildInsertRequest("hola", 5), {
    requests: [{ insertText: { location: { index: 5 }, text: "hola" } }],
  });
  assert.deepEqual(buildReplaceRequest("{{cliente}}", "Ana", true), {
    requests: [
      {
        replaceAllText: {
          containsText: { text: "{{cliente}}", matchCase: true },
          replaceText: "Ana",
        },
      },
    ],
  });
});
