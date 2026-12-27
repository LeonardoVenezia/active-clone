import "server-only";

export async function testGoogle(credentials: Record<string, string>) {
  const token = credentials.GOOGLE_SHEETS_ACCESS_TOKEN;
  if (!token) {
    return { success: false, error: "GOOGLE_SHEETS_ACCESS_TOKEN is required" };
  }
  try {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 401) {
      return { success: false, error: "El token de Google vencio o no es valido" };
    }
    if (!response.ok) {
      return { success: false, error: `Google respondio HTTP ${response.status}` };
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
