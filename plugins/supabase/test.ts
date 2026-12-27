import {
  hasSupabaseCredentials,
  NOT_CONFIGURED_ERROR,
  projectUrl,
  supabaseRequest,
} from "./api";

export async function testSupabase(credentials: Record<string, string>) {
  try {
    if (!hasSupabaseCredentials(credentials)) {
      return { success: false, error: NOT_CONFIGURED_ERROR };
    }
    if (!projectUrl(credentials.SUPABASE_URL)) {
      return { success: false, error: "La URL del proyecto de Supabase no es valida" };
    }
    // El root de PostgREST devuelve el OpenAPI: prueba URL y key sin depender
    // de que exista una tabla concreta.
    const response = await fetch(
      `${projectUrl(credentials.SUPABASE_URL) as string}/rest/v1/`,
      {
        headers: {
          apikey: credentials.SUPABASE_SERVICE_KEY ?? "",
          Authorization: `Bearer ${credentials.SUPABASE_SERVICE_KEY ?? ""}`,
        },
        signal: AbortSignal.timeout(15_000),
      }
    );
    if (response.status === 401 || response.status === 403) {
      return { success: false, error: "Supabase rechazo la service key" };
    }
    if (!response.ok) {
      return { success: false, error: `Supabase respondio HTTP ${response.status}` };
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
