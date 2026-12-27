// Chilexpress Developers: https://developers.wschilexpress.com
// Auth: Ocp-Apim-Subscription-Key, one subscription per API in the developer portal.
// Test host testservices.wschilexpress.com, production host services.wschilexpress.com.
export const CHILEXPRESS_TEST_HOST = "https://testservices.wschilexpress.com";
export const CHILEXPRESS_PROD_HOST = "https://services.wschilexpress.com";

export const NOT_CONFIGURED_ERROR =
  "Chilexpress subscription key is not configured. Please add it in Project Integrations.";

type CredentialsLike = { CHILEXPRESS_SUBSCRIPTION_KEY?: string; CHILEXPRESS_ENVIRONMENT?: string };

export function hasChilexpressCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.CHILEXPRESS_SUBSCRIPTION_KEY);
}

export function chilexpressHost(credentials: CredentialsLike): string {
  return credentials.CHILEXPRESS_ENVIRONMENT === "production" ? CHILEXPRESS_PROD_HOST : CHILEXPRESS_TEST_HOST;
}

export async function chilexpressRequest(
  credentials: CredentialsLike,
  path: string,
  body: unknown
): Promise<unknown> {
  const response = await fetch(`${chilexpressHost(credentials)}${path}`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": credentials.CHILEXPRESS_SUBSCRIPTION_KEY ?? "",
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Invalid Chilexpress subscription key, or the key is not subscribed to this API");
    }
    let message = "";
    try {
      const data = (await response.json()) as { message?: string; error?: string };
      message = data.message ?? data.error ?? "";
    } catch {
      // Response was not JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}
