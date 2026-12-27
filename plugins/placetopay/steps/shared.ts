import "server-only";

export {
  PLACETOPAY_URLS,
  type PlacetoPayAuth,
  type PlacetoPayEnvironment,
  buildAuth,
  resolveBaseUrl,
  resolveEnvironment,
} from "./auth";

export const NOT_CONFIGURED_ERROR =
  "PlacetoPay is not configured. Add the site login and the secret key in the integration settings.";

export async function readPlacetoPayError(
  response: Response,
  fallback: string
): Promise<string> {
  let detail = "";
  try {
    const body = (await response.json()) as {
      status?: { message?: string; reason?: string };
    };
    const message = body.status?.message ?? body.status?.reason;
    detail = message ? `: ${message}` : "";
  } catch {
    // body was not JSON; keep the status only
  }
  if (response.status === 401) {
    return `${fallback}: PlacetoPay rejected the login or the secret key (HTTP 401)${detail}.`;
  }
  return `${fallback}: HTTP ${response.status}${detail}`;
}
