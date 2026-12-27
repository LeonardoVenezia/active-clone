// Estafeta official web services (SOAP). The WSDLs are public:
// tracking  https://tracking.estafeta.com/Service.asmx?WSDL  (ExecuteQuery)
// cotizador https://frecuenciacotizador.estafeta.com/Service.asmx?WSDL (FrecuenciaCotizador)
// Every call needs the subscriber id and the web service user and password.
export const ESTAFETA_TRACKING_URL = "https://tracking.estafeta.com/Service.asmx";
export const ESTAFETA_QUOTE_URL = "https://frecuenciacotizador.estafeta.com/Service.asmx";
export const ESTAFETA_NS = "http://www.estafeta.com/";

export const SOAP_NOT_CONFIGURED =
  "Estafeta web service subscriber id, user or password is not configured. Please add them in Project Integrations.";

type CredentialsLike = { ESTAFETA_SUSCRIBER_ID?: string; ESTAFETA_LOGIN?: string; ESTAFETA_PASSWORD?: string };

export function hasEstafetaSoapCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.ESTAFETA_SUSCRIBER_ID && credentials.ESTAFETA_LOGIN && credentials.ESTAFETA_PASSWORD);
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function estafetaSoap(
  url: string,
  action: string,
  body: string
): Promise<string> {
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: `"${action}"`,
    },
    body: envelope,
  });
  const text = await response.text();
  if (!response.ok && !text.includes("soap:Fault")) {
    throw new Error(`HTTP ${response.status}`);
  }
  return text;
}

/** Pulls the first value of a tag out of a SOAP response. */
export function tagValue(xml: string, tag: string): string {
  const match = new RegExp(`<(?:[\\w-]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`).exec(xml);
  return match ? match[1].trim() : "";
}
