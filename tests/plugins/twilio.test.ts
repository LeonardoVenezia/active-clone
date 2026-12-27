import assert from "node:assert/strict";
import { test } from "node:test";
import {
  normalizePhone,
  parseMessage,
  parseMessages,
  withChannel,
} from "../../plugins/twilio/api";

test("el telefono queda en E.164", () => {
  assert.equal(normalizePhone("+54 9 11 2345-6789"), "+5491123456789");
  assert.equal(normalizePhone("5491123456789"), "+5491123456789");
  assert.equal(normalizePhone("(011) 2345-6789"), null);
});

test("un telefono invalido devuelve null", () => {
  for (const value of [undefined, "", "123", "abc", "1234567890123456789"]) {
    assert.equal(normalizePhone(value), null);
  }
});

test("el canal de WhatsApp agrega el prefijo", () => {
  assert.equal(
    withChannel("+5491123456789", "whatsapp"),
    "whatsapp:+5491123456789"
  );
  assert.equal(withChannel("+5491123456789", "sms"), "+5491123456789");
  assert.equal(withChannel("+5491123456789", undefined), "+5491123456789");
});

test("el mensaje se normaliza y tolera payloads raros", () => {
  const message = parseMessage({
    sid: "SM1",
    status: "queued",
    to: "+5491123456789",
    from: "+14155238886",
    body: "hola",
    date_created: "Sun, 27 Dec 2026 22:00:00 +0000",
    error_code: null,
  });
  assert.equal(message.sid, "SM1");
  assert.equal(message.errorCode, null);
  assert.deepEqual(parseMessage(null), {
    sid: "",
    status: "",
    to: "",
    from: "",
    body: "",
    dateCreated: "",
    errorCode: null,
  });
  assert.equal(parseMessages({ messages: [{ sid: "SM2" }] })[0].sid, "SM2");
  assert.deepEqual(parseMessages(null), []);
});
