// Servientrega guide web service (SOAP): http://web.servientrega.com:8081/generacionguias.asmx
// The WSDL is public and lists 27 operations; every call carries an AuthHeader with
// login, pwd, Id_CodFacturacion and Nombre_Cargue, the credentials the account gets.
export const SERVIENTREGA_URL = "http://web.servientrega.com:8081/generacionguias.asmx";
export const SERVIENTREGA_NS = "http://tempuri.org/";

export const NOT_CONFIGURED_ERROR =
  "Servientrega login, password or billing code is not configured. Please add them in Project Integrations.";

type CredentialsLike = {
  SERVIENTREGA_LOGIN?: string;
  SERVIENTREGA_PASSWORD?: string;
  SERVIENTREGA_BILLING_CODE?: string;
  SERVIENTREGA_CARGO_NAME?: string;
};

export function hasServientregaCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.SERVIENTREGA_LOGIN && credentials.SERVIENTREGA_PASSWORD && credentials.SERVIENTREGA_BILLING_CODE);
}

export function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function servientregaSoap(
  credentials: CredentialsLike,
  operation: string,
  innerXml: string
): Promise<string> {
  const auth = `<AuthHeader xmlns="${SERVIENTREGA_NS}">
    <login>${escapeXml(credentials.SERVIENTREGA_LOGIN ?? "")}</login>
    <pwd>${escapeXml(credentials.SERVIENTREGA_PASSWORD ?? "")}</pwd>
    <Id_CodFacturacion>${escapeXml(credentials.SERVIENTREGA_BILLING_CODE ?? "")}</Id_CodFacturacion>
    <Nombre_Cargue>${escapeXml(credentials.SERVIENTREGA_CARGO_NAME ?? "")}</Nombre_Cargue>
  </AuthHeader>`;
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Header>${auth}</soap:Header>
  <soap:Body><${operation} xmlns="${SERVIENTREGA_NS}">${innerXml}</${operation}></soap:Body>
</soap:Envelope>`;
  const response = await fetch(SERVIENTREGA_URL, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${SERVIENTREGA_NS}${operation}"` },
    body: envelope,
  });
  const text = await response.text();
  if (!response.ok && !text.includes("soap:Fault")) throw new Error(`HTTP ${response.status}`);
  return text;
}
