import "server-only";

import { fetchCredentials } from "@/lib/credential-fetcher";
import { type StepInput, withStepLogging } from "@/lib/steps/step-handler";
import { escapeXml, hasServientregaCredentials, NOT_CONFIGURED_ERROR, servientregaSoap } from "../soap";
import type { ServientregaCredentials } from "../credentials";

type Result = { success: true; raw: string } | { success: false; error: string };
export type CrearEnvioInput = StepInput & { envios: string; integrationId?: string };

/** Serializes each object as an EnviosExterno element, using the WSDL field names as tags. */
function toEnvioXml(record: Record<string, unknown>): string {
  const inner = Object.entries(record)
    .map(([key, value]) => `<${key}>${escapeXml(value === null || value === undefined ? "" : String(value))}</${key}>`)
    .join("");
  return `<EnviosExterno>${inner}</EnviosExterno>`;
}

async function stepHandler(input: CrearEnvioInput, credentials: ServientregaCredentials): Promise<Result> {
  if (!hasServientregaCredentials(credentials)) return { success: false, error: NOT_CONFIGURED_ERROR };
  let records: Record<string, unknown>[];
  try {
    const parsed = JSON.parse(input.envios || "[]");
    records = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return { success: false, error: "Envios must be a valid JSON array" };
  }
  if (records.length === 0) return { success: false, error: "Envios cannot be empty" };
  try {
    const raw = await servientregaSoap(
      credentials,
      "CrearEnvioExterno",
      `<envios><objEnvios>${records.map(toEnvioXml).join("")}</objEnvios></envios>`
    );
    return { success: true, raw };
  } catch (error) {
    return { success: false, error: `Failed to create the shipments: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function crearEnvioStep(input: CrearEnvioInput): Promise<Result> {
  "use step";
  const credentials = input.integrationId ? await fetchCredentials(input.integrationId) : {};
  return withStepLogging(input, () => stepHandler(input, credentials));
}
crearEnvioStep.maxRetries = 0;

export const _integrationType = "servientrega";
