import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { hasNubefactCredentials, nubefactError, nubefactPost, NOT_CONFIGURED_ERROR } from "../api";
import type { NubefactCredentials } from "../credentials";

type Result =
  | {
      success: true;
      serie: string;
      numero: number;
      enlacePdf: string;
      enlaceXml: string;
      aceptadaPorSunat: boolean;
      sunatDescription: string;
    }
  | { success: false; error: string };

type Input = StepInput & {
  documentType?: string | number;
  serie?: string;
  numero?: string | number;
  clientDocType?: string | number;
  clientDocNumber?: string;
  clientName?: string;
  clientAddress?: string;
  clientEmail?: string;
  issueDate?: string;
  currency?: string | number;
  description?: string;
  unit?: string;
  productCode?: string;
  quantity?: string | number;
  unitPrice?: string | number;
  taxRate?: string | number;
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

/** dd-mm-yyyy in Lima time, the format Nubefact expects. */
function todayInPeru(): string {
  const parts = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}-${get("month")}-${get("year")}`;
}

async function stepHandler(input: Input, credentials: NubefactCredentials): Promise<Result> {
  if (!hasNubefactCredentials(credentials)) {
    return { success: false, error: NOT_CONFIGURED_ERROR };
  }

  const serie = text(input.serie) || "FFF1";
  const numero = numberOr(input.numero, Number.NaN);
  const clientDocNumber = text(input.clientDocNumber);
  const clientName = text(input.clientName);
  const description = text(input.description);
  const unitPrice = numberOr(input.unitPrice, Number.NaN);
  const quantity = numberOr(input.quantity, 1);
  const taxRate = numberOr(input.taxRate, 18);

  if (!Number.isFinite(numero) || numero <= 0) {
    return { success: false, error: "El número de comprobante es obligatorio y debe ser mayor a cero" };
  }
  if (!clientDocNumber) return { success: false, error: "El documento del cliente es obligatorio" };
  if (!clientName) return { success: false, error: "La denominación del cliente es obligatoria" };
  if (!description) return { success: false, error: "La descripción del ítem es obligatoria" };
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return { success: false, error: "El precio unitario debe ser un número mayor a cero" };
  }

  // precio_unitario includes IGV; valor_unitario is the base without it.
  const valorUnitario = round2(unitPrice / (1 + taxRate / 100));
  const subtotal = round2(valorUnitario * quantity);
  const igv = round2(subtotal * (taxRate / 100));
  const total = round2(subtotal + igv);

  const body: Record<string, unknown> = {
    operacion: "generar_comprobante",
    tipo_de_comprobante: numberOr(input.documentType, 1),
    serie,
    numero,
    sunat_transaction: 1,
    cliente_tipo_de_documento: numberOr(input.clientDocType, 6),
    cliente_numero_de_documento: clientDocNumber,
    cliente_denominacion: clientName,
    cliente_direccion: text(input.clientAddress),
    cliente_email: text(input.clientEmail),
    fecha_de_emision: text(input.issueDate) || todayInPeru(),
    moneda: numberOr(input.currency, 1),
    porcentaje_de_igv: taxRate,
    total_gravada: subtotal,
    total_igv: igv,
    total,
    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: false,
    items: [
      {
        unidad_de_medida: text(input.unit) || "NIU",
        codigo: text(input.productCode) || "001",
        descripcion: description,
        cantidad: quantity,
        valor_unitario: valorUnitario,
        precio_unitario: unitPrice,
        subtotal,
        tipo_de_igv: 1,
        igv,
        total,
        anticipo_regularizacion: false,
      },
    ],
  };

  try {
    const response = await nubefactPost(credentials, body);
    const rejection = nubefactError(response);
    if (rejection) {
      return { success: false, error: `SUNAT rechazó el comprobante: ${rejection}` };
    }
    return {
      success: true,
      serie: String(response.serie ?? serie),
      numero: Number(response.numero ?? numero),
      enlacePdf: String(response.enlace_del_pdf ?? ""),
      enlaceXml: String(response.enlace_del_xml ?? ""),
      aceptadaPorSunat: response.aceptada_por_sunat !== false,
      sunatDescription: String(response.sunat_description ?? ""),
    };
  } catch (error) {
    return {
      success: false,
      error: `No se pudo emitir el comprobante: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function createInvoiceStep(input: Input): Promise<Result> {
  "use step";

  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
createInvoiceStep.maxRetries = 0;

export const _integrationType = "nubefact";
