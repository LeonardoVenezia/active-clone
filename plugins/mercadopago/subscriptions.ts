// Helpers puros de suscripciones (preapproval), sin server-only para que
// los tests puedan importarlos.

export type CreateSubscriptionCoreInput = {
  reason?: string;
  amount?: string;
  currency?: string;
  frequency?: string;
  frequencyType?: string;
  payerEmail?: string;
  externalReference?: string;
  backUrl?: string;
  planId?: string;
};

const FREQUENCY_TYPES = new Set(["days", "months"]);

/** Valida y arma el cuerpo de POST /preapproval. */
export function buildSubscription(input: CreateSubscriptionCoreInput):
  | { body: Record<string, unknown> }
  | { error: string } {
  const planId = (input.planId ?? "").trim();
  const body: Record<string, unknown> = {};
  if (planId) {
    body.preapproval_plan_id = planId;
  } else {
    const reason = (input.reason ?? "").trim();
    if (!reason) {
      return { error: "Falta el motivo (reason): es lo que ve el cliente en el checkout" };
    }
    if (reason.length > 60) {
      return { error: "El motivo no puede pasar de 60 caracteres" };
    }
    body.reason = reason;
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: "Falta el monto de la suscripcion (tiene que ser mayor a 0)" };
    }
    const currency = (input.currency ?? "").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      return { error: "La moneda tiene que ser un codigo de tres letras, por ejemplo ARS" };
    }
    const frequency = Number(input.frequency);
    if (!Number.isFinite(frequency) || frequency <= 0) {
      return { error: "Falta la frecuencia (cada cuantos dias o meses se cobra)" };
    }
    const frequencyType = (input.frequencyType ?? "months").trim().toLowerCase();
    if (!FREQUENCY_TYPES.has(frequencyType)) {
      return { error: 'La frecuencia tiene que ser "days" o "months"' };
    }
    body.auto_recurring = {
      frequency: Math.floor(frequency),
      frequency_type: frequencyType,
      transaction_amount: amount,
      currency_id: currency,
    };
  }
  const payerEmail = (input.payerEmail ?? "").trim();
  if (payerEmail) {
    body.payer_email = payerEmail;
  }
  const externalReference = (input.externalReference ?? "").trim();
  if (externalReference) {
    body.external_reference = externalReference;
  }
  const backUrl = (input.backUrl ?? "").trim();
  if (backUrl) {
    body.back_url = backUrl;
  }
  return { body };
}
