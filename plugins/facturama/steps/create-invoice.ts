import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { facturamaRequest, hasFacturamaCredentials, NOT_CONFIGURED_ERROR } from "../api";
import type { FacturamaCredentials } from "../credentials";

type Result =
  | { success: true; id: string; uuid: string; folio: string; serie: string; total: number; status: string }
  | { success: false; error: string };

type Input = StepInput & {
  receiverRfc?: string;
  receiverName?: string;
  cfdiUse?: string;
  fiscalRegime?: string;
  taxZipCode?: string;
  paymentForm?: string;
  paymentMethod?: string;
  expeditionPlace?: string;
  currency?: string;
  description?: string;
  productCode?: string;
  unitCode?: string;
  unit?: string;
  quantity?: string | number;
  unitPrice?: string | number;
  taxRate?: string | number;
  folio?: string;
  nameId?: string;
  integrationId?: string;
};

const round2 = (value: number): number => Math.round(value * 100) / 100;

function text(value: string | number | undefined): string {
  return value === undefined || value === null ? "" : String(value).trim();
}

function numberOr(value: string | number | undefined, fallback: number): number {
  const parsed = Number(text(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function stepHandler(input: Input, credentials: FacturamaCredentials): Promise<Result> {
  if (!hasFacturamaCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const receiverRfc = text(input.receiverRfc).toUpperCase();
  const receiverName = text(input.receiverName).toUpperCase();
  const description = text(input.description);
  const taxZipCode = text(input.taxZipCode);
  const unitPrice = numberOr(input.unitPrice, Number.NaN);
  const quantity = numberOr(input.quantity, 1);
  const taxRate = numberOr(input.taxRate, 0.16);

  if (!receiverRfc) return { success: false, error: "El RFC del receptor es obligatorio" };
  if (!receiverName) return { success: false, error: "El nombre del receptor es obligatorio" };
  if (!description) return { success: false, error: "La descripción del concepto es obligatoria" };
  if (!taxZipCode) return { success: false, error: "El código postal del receptor es obligatorio (TaxZipCode)" };
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return { success: false, error: "El precio unitario debe ser un número mayor a cero" };
  }
  if (quantity <= 0) return { success: false, error: "La cantidad debe ser mayor a cero" };

  const subtotal = round2(unitPrice * quantity);
  const taxTotal = round2(subtotal * taxRate);
  const item: Record<string, unknown> = {
    ProductCode: text(input.productCode) || "01010101",
    Description: description,
    Unit: text(input.unit) || "NO APLICA",
    UnitCode: text(input.unitCode) || "E48",
    UnitPrice: unitPrice,
    Quantity: quantity,
    Subtotal: subtotal,
    TaxObject: taxRate > 0 ? "02" : "01",
    Total: round2(subtotal + taxTotal),
  };
  if (taxRate > 0) {
    item.Taxes = [
      { Total: taxTotal, Name: "IVA", Base: subtotal, Rate: taxRate, IsRetention: false },
    ];
  }

  const body: Record<string, unknown> = {
    NameId: text(input.nameId) || "1",
    CfdiType: "I",
    PaymentForm: text(input.paymentForm) || "03",
    PaymentMethod: text(input.paymentMethod) || "PUE",
    Currency: text(input.currency) || "MXN",
    Receiver: {
      Rfc: receiverRfc,
      Name: receiverName,
      CfdiUse: text(input.cfdiUse) || "G03",
      TaxZipCode: taxZipCode,
      FiscalRegime: text(input.fiscalRegime) || "616",
    },
    Items: [item],
  };
  const folio = text(input.folio);
  if (folio) body.Folio = folio;
  const expeditionPlace = text(input.expeditionPlace);
  if (expeditionPlace) body.ExpeditionPlace = expeditionPlace;

  try {
    const data = (await facturamaRequest(credentials, "/3/cfdis", { method: "POST", body })) as {
      Id?: string;
      Folio?: string;
      Serie?: string;
      Total?: number;
      Status?: string;
      Complement?: { TaxStamp?: { Uuid?: string } };
    };
    return {
      success: true,
      id: String(data.Id ?? ""),
      uuid: String(data.Complement?.TaxStamp?.Uuid ?? ""),
      folio: String(data.Folio ?? ""),
      serie: String(data.Serie ?? ""),
      total: Number(data.Total ?? 0),
      status: String(data.Status ?? ""),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo timbrar el CFDI: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createInvoiceStep.maxRetries = 0;

export const _integrationType = "facturama";
