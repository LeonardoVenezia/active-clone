/** Constantes del servidor MCP de active-clone. */

/** Versión que hablamos por defecto (Streamable HTTP, sin sesión). */
export const MCP_PROTOCOL_VERSION = "2025-06-18";

/** Versiones que aceptamos si el cliente pide una anterior. */
export const MCP_SUPPORTED_VERSIONS: readonly string[] = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export const SERVER_INFO = {
  name: "active-clone",
  version: "0.1.0",
} as const;
