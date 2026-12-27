// Browser-safe: the client bundle imports this file through the plugin index.
const URLS: Record<string, string> = {
  sandbox: "https://sandbox.api.payulatam.com/payments-api/4.0/service.cgi",
  production: "https://api.payulatam.com/payments-api/4.0/service.cgi",
};

export async function testPayu(credentials: Record<string, string>) {
  try {
    const apiKey = credentials.PAYU_API_KEY;
    const apiLogin = credentials.PAYU_API_LOGIN;
    if (!(apiKey && apiLogin)) {
      return { success: false, error: "The API key and the API login are required" };
    }

    const url = URLS[credentials.PAYU_ENVIRONMENT ?? "sandbox"] ?? URLS.sandbox;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        language: "es",
        command: "TRANSACTION_RESPONSE_DETAIL",
        merchant: { apiKey, apiLogin },
        details: { transactionId: "00000000-0000-0000-0000-000000000000" },
        test: true,
      }),
    });

    const body = (await response.json().catch(() => ({}))) as {
      code?: string;
      error?: string;
    };
    const message = `${body.code ?? ""} ${body.error ?? ""}`.toUpperCase();

    if (message.includes("AUTHENTICATION") || message.includes("API LOGIN")) {
      return { success: false, error: "PayU rejected the API key or the API login" };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
