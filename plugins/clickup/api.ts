// ClickUp API v2: https://api.clickup.com/api/v2
// Auth: token personal (pk_...) en el header Authorization, sin "Bearer".
export const CLICKUP_API = "https://api.clickup.com/api/v2";

export const NOT_CONFIGURED_ERROR =
  "ClickUp is not configured. Add the personal API token in Project Integrations.";

type CredentialsLike = { CLICKUP_API_TOKEN?: string };

export function hasClickupCredentials(credentials: CredentialsLike): boolean {
  return Boolean(credentials.CLICKUP_API_TOKEN);
}

export async function clickupRequest(
  credentials: CredentialsLike,
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown
): Promise<unknown> {
  const response = await fetch(`${CLICKUP_API}${path}`, {
    method,
    headers: {
      Authorization: credentials.CLICKUP_API_TOKEN ?? "",
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("ClickUp rechazo el token");
    }
    if (response.status === 404) {
      throw new Error("No encontre la lista o la tarea. Revisa el ID.");
    }
    let message = "";
    try {
      const data = (await response.json()) as { err?: string; ECODE?: string };
      message = data.err ?? data.ECODE ?? "";
    } catch {
      // La respuesta no era JSON.
    }
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

export type ClickupTask = {
  id: string;
  name: string;
  status: string;
  url: string;
  dueDate: string;
  assignees: string[];
};

export function parseTask(raw: unknown): ClickupTask {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const status = obj.status;
  const assignees = Array.isArray(obj.assignees) ? obj.assignees : [];
  return {
    id: typeof obj.id === "string" ? obj.id : "",
    name: typeof obj.name === "string" ? obj.name : "",
    status:
      status && typeof status === "object"
        ? String((status as Record<string, unknown>).status ?? "")
        : "",
    url: typeof obj.url === "string" ? obj.url : "",
    dueDate:
      obj.due_date === null || obj.due_date === undefined
        ? ""
        : String(obj.due_date),
    assignees: assignees
      .map((person) =>
        person && typeof person === "object"
          ? String((person as Record<string, unknown>).username ?? "")
          : ""
      )
      .filter(Boolean),
  };
}

export function parseTasks(raw: unknown): ClickupTask[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return Array.isArray(obj.tasks) ? obj.tasks.map(parseTask) : [];
}
