import assert from "node:assert/strict";
import { test } from "node:test";
import {
  mailBody,
  normalizeEmail,
  parseRecipients,
  parseTemplates,
} from "../../plugins/sendgrid/api";

test("los destinatarios se separan y aceptan nombre", () => {
  assert.deepEqual(parseRecipients("ana@correo.com, luis@correo.com"), [
    { email: "ana@correo.com" },
    { email: "luis@correo.com" },
  ]);
  assert.deepEqual(parseRecipients("Ana <ana@correo.com>"), [
    { email: "ana@correo.com", name: "Ana" },
  ]);
  assert.deepEqual(parseRecipients(undefined), []);
});

test("el email se valida", () => {
  assert.equal(normalizeEmail(" ANA@Correo.COM "), "ana@correo.com");
  assert.equal(normalizeEmail("ana"), null);
});

// La API tipa cada personalizacion como Record<string, unknown> porque
// SendGrid acepta campos que no modelamos; el tipo del test tiene que decir
// lo mismo, no lo que nos gustaria.
type MailBody = {
  personalizations: Record<string, unknown>[];
  from: { email: string; name?: string };
  subject?: string;
  content?: Array<{ type: string; value: string }>;
  template_id?: string;
};

test("el cuerpo usa texto o plantilla, nunca los dos", () => {
  const withText: MailBody = mailBody({
    to: [{ email: "ana@correo.com" }],
    from: { email: "hola@mitienda.com" },
    subject: "Hola",
    text: "Cuerpo",
  });
  assert.deepEqual(withText.personalizations[0].to, [
    { email: "ana@correo.com" },
  ]);
  assert.equal(withText.subject, "Hola");
  assert.equal(withText.template_id, undefined);

  const withTemplate: MailBody = mailBody({
    to: [{ email: "ana@correo.com" }],
    from: { email: "hola@mitienda.com" },
    templateId: "d-123",
    templateData: { nombre: "Ana" },
  });
  assert.equal(withTemplate.template_id, "d-123");
  assert.equal(withTemplate.subject, undefined);
  assert.deepEqual(withTemplate.personalizations[0].dynamic_template_data, {
    nombre: "Ana",
  });
});

test("las plantillas se normalizan y toleran payloads raros", () => {
  assert.deepEqual(
    parseTemplates({ result: [{ id: "d-1", name: "Pedido" }] }),
    [{ id: "d-1", name: "Pedido", updatedAt: "" }]
  );
  assert.deepEqual(parseTemplates(null), []);
  assert.deepEqual(parseTemplates({ result: "nada" }), []);
});
