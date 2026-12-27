import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCard, parseCards, parseTrelloId } from "../../plugins/trello/api";

test("el ID se acepta pelado o desde la URL", () => {
  const id = "5f1a2b3c4d5e6f7a8b9c0d1e";
  assert.equal(parseTrelloId(id), id);
  assert.equal(parseTrelloId(`https://trello.com/c/abc/${id}`), id);
  assert.equal(parseTrelloId("5F1A2B3C4D5E6F7A8B9C0D1E"), id);
});

test("un ID invalido devuelve null", () => {
  for (const value of [undefined, "", "  ", "corto", "con espacios!"]) {
    assert.equal(parseTrelloId(value), null);
  }
});

test("la tarjeta se normaliza y tolera payloads raros", () => {
  const card = parseCard({
    id: "c1",
    name: "Pedido 123",
    desc: "Enviar hoy",
    due: "2026-12-30T18:00:00Z",
    idList: "l1",
    url: "https://trello.com/c/c1",
    closed: false,
  });
  assert.equal(card.listId, "l1");
  assert.equal(card.closed, false);
  assert.deepEqual(parseCard(null), {
    id: "",
    name: "",
    desc: "",
    due: "",
    listId: "",
    url: "",
    closed: false,
  });
  assert.deepEqual(parseCards("nada"), []);
  assert.equal(parseCards([{ id: "x" }]).length, 1);
});
