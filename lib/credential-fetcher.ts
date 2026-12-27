/**
 * Credential Fetcher
 *
 * SECURITY: Steps should fetch credentials at runtime using only an integration ID reference.
 * This ensures:
 * 1. Credentials are never passed as step parameters (not logged in observability)
 * 2. Credentials are reconstructed in secure, non-persisted contexts (in-memory only)
 * 3. Works for both production and test runs
 *
 * Pattern:
 * - Step input: { integrationId: "abc123", ...otherParams }  ← Safe to log
 * - Step fetches: credentials = await fetchCredentials(integrationId)  ← Not logged
 * - Step uses: apiClient.call(credentials.apiKey)  ← In memory only
 * - Step returns: { result: data }  ← Safe to log (no credentials)
 */
import "server-only";

import { withFreshOAuthToken } from "@/lib/oauth/tokens";
import { getCredentialMapping, getIntegration } from "@/plugins";
import { withFreshMercadoPagoToken } from "@/plugins/mercadopago/refresh";
import { getIntegrationById } from "./db/integrations";
import { rememberCredentialValues } from "./steps/credential-scrub";
import type { IntegrationConfig, IntegrationType } from "./types/integration";

// WorkflowCredentials is now a generic record since plugins define their own keys
export type WorkflowCredentials = Record<string, string | undefined>;

// System integrations that don't have plugins need hardcoded mapping
const SYSTEM_CREDENTIAL_MAPPERS: Record<
  string,
  (config: IntegrationConfig) => WorkflowCredentials
> = {
  database: (config) => {
    const creds: WorkflowCredentials = {};
    if (config.url) {
      creds.DATABASE_URL = config.url;
    }
    return creds;
  },
};

/**
 * Map integration config to WorkflowCredentials format
 * Uses plugin registry for plugin integrations, hardcoded mappers for system integrations
 */
function mapIntegrationConfig(
  integrationType: IntegrationType,
  config: IntegrationConfig
): WorkflowCredentials {
  // Check for system integrations first
  const systemMapper = SYSTEM_CREDENTIAL_MAPPERS[integrationType];
  if (systemMapper) {
    return systemMapper(config);
  }

  // Look up plugin from registry and auto-generate credential mapping
  const plugin = getIntegration(integrationType);
  if (plugin) {
    return getCredentialMapping(plugin, config);
  }

  // Fallback for unknown integrations
  return {};
}

/**
 * Fetch credentials for an integration by ID
 *
 * @param integrationId - The ID of the integration to fetch credentials for
 * @returns WorkflowCredentials object with the integration's credentials
 */
export async function fetchCredentials(
  integrationId: string,
  /** Dueño esperado de la conexión. Si viene, una conexión ajena no se descifra. */
  expectedUserId?: string
): Promise<WorkflowCredentials> {
  console.log("[Credential Fetcher] Fetching integration:", integrationId);

  const integration = await getIntegrationById(integrationId, expectedUserId);

  if (!integration) {
    console.log("[Credential Fetcher] Integration not found");
    return {};
  }

  console.log("[Credential Fetcher] Found integration:", integration.type);

  // OAuth connections whose access token expires get a fresh token here.
  const fresh =
    integration.type === "mercadopago"
      ? await withFreshMercadoPagoToken(integration)
      : await withFreshOAuthToken(integration);

  const credentials = mapIntegrationConfig(fresh.type, fresh.config);

  // Los valores quedan registrados para que el historial los pueda tapar aunque
  // el secreto viaje dentro de un texto (ver lib/steps/credential-scrub.ts).
  rememberCredentialValues(integrationId, credentials);

  console.log(
    "[Credential Fetcher] Returning credentials for type:",
    integration.type
  );

  return credentials;
}

/**
 * Legacy function name for backward compatibility
 * Now fetches by integration ID instead of workflow ID
 */
export function fetchIntegrationCredentials(
  integrationId: string
): Promise<WorkflowCredentials> {
  return fetchCredentials(integrationId);
}
