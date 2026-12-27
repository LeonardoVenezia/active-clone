import "server-only";

export async function testMicrosoft(credentials: Record<string, string>) {
  const token = credentials.MICROSOFT_ACCESS_TOKEN;
  if (!token) {
    return { success: false, error: "MICROSOFT_ACCESS_TOKEN is required" };
  }
  try {
    const response = await fetch(
      "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName",
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (response.status === 401) {
      return { success: false, error: "El token de Microsoft vencio o no es valido" };
    }
    if (!response.ok) {
      return { success: false, error: `Microsoft respondio HTTP ${response.status}` };
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
