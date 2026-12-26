/**
 * Resumen de capacidades para un pedido concreto: qué apps menciona, qué puede
 * hacer cada una y si están conectadas. Determinista y recortado por pedido,
 * para no volver a mandar el catálogo entero al prompt.
 *
 * Este archivo es puro (sin base de datos ni red) para poder probarlo solo.
 */

export type KnownApp = { id: string; name: string; aliases?: string[] };
export type AppFacts = {
  id: string;
  name: string;
  actions: string[];
  triggers?: string[];
  status:
    | "connected"
    | "not_connected"
    | "pending"
    | "needs_attention"
    | "check_failed";
  how?: string;
  description?: string;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Apps del catálogo que el texto menciona, en el orden en que aparecen. */
export function detectApps(text: string, known: KnownApp[]): string[] {
  const t = norm(text);
  const hits: { id: string; at: number }[] = [];
  for (const app of known) {
    const names = [app.id, app.name, ...(app.aliases ?? [])]
      .map(norm)
      .filter((n) => n.length >= 3);
    let at = -1;
    for (const n of names) {
      const i = t.indexOf(n);
      if (i >= 0 && (at === -1 || i < at)) {
        at = i;
      }
    }
    if (at >= 0) {
      hits.push({ id: app.id, at });
    }
  }
  return [...new Set(hits.sort((a, b) => a.at - b.at).map((h) => h.id))];
}

const STATUS_TEXT: Record<AppFacts["status"], string> = {
  connected: "CONECTADA",
  not_connected: "sin conectar",
  pending: "conexión a medio terminar",
  needs_attention: "conexión que necesita permisos revisados",
  check_failed: "no pude verificar la conexión",
};

export type BriefInput = {
  apps: AppFacts[];
  /** Apps mencionadas que no son del catálogo nativo: se buscan en vivo. */
  external?: string[];
  builtInSteps: string[];
  /** Tope duro en caracteres (≈4 por token). */
  maxChars?: number;
  actionsPerApp?: number;
};

export type Brief = {
  text: string;
  included: string[];
  dropped: string[];
  estimatedTokens: number;
};

/**
 * Arma el texto del resumen. Nunca pasa de `maxChars`: primero entran las apps
 * mencionadas en orden, y lo que no entra se informa como recortado en vez de
 * desaparecer en silencio.
 */
function formatAppLine(app: AppFacts, actionsPerApp: number): string {
  const actions = app.actions.slice(0, actionsPerApp);
  const more =
    app.actions.length > actions.length
      ? ` (+${app.actions.length - actions.length} más)`
      : "";
  const triggers = app.triggers?.length
    ? `. Disparadores: ${app.triggers.slice(0, 4).join(", ")}`
    : "";
  const how = app.how ? `; ${app.how}` : "";
  const desc = app.description ? ` ${app.description.slice(0, 90)}.` : "";
  return `- ${app.id} (${app.name}) [${STATUS_TEXT[app.status]}${how}]:${desc} Acciones: ${actions.join(", ") || "ninguna"}${more}${triggers}`;
}

function appendExtras(args: {
  lines: string[];
  included: string[];
  dropped: string[];
  ext: string[];
  used: () => number;
  maxChars: number;
}): void {
  const { lines, included, dropped, ext, used, maxChars } = args;
  if (ext.length) {
    const line = `Apps externas mencionadas (no son del catálogo nativo: buscalas con find_external_apps antes de planear con ellas): ${ext.join(", ")}.`;
    if (used() + line.length + 1 <= maxChars) {
      lines.push(line);
      included.push(...ext);
    } else {
      dropped.push(...ext);
    }
  }
  if (dropped.length) {
    const line = `Recortado por tamaño: ${dropped.join(", ")}. Si el pedido los necesita, buscalos con find_external_apps.`;
    if (used() + line.length + 1 <= maxChars) {
      lines.push(line);
    }
  }
}

export function assembleBrief(input: BriefInput): Brief {
  const maxChars = input.maxChars ?? 6000;
  const actionsPerApp = input.actionsPerApp ?? 8;
  const header =
    "CAPACIDADES PARA ESTE PEDIDO (lista real; si algo no está acá, no lo prometas):";
  const steps = `Pasos propios: ${input.builtInSteps.join(", ")}.`;
  const lines: string[] = [header, steps];
  const included: string[] = [];
  const dropped: string[] = [];
  const used = () => lines.join("\n").length;

  for (const app of input.apps) {
    const line = formatAppLine(app, actionsPerApp);
    if (used() + line.length + 1 > maxChars) {
      dropped.push(app.id);
      continue;
    }
    lines.push(line);
    included.push(app.id);
  }

  const ext = (input.external ?? []).filter(
    (e) => !input.apps.some((a) => a.id === e)
  );
  appendExtras({ lines, included, dropped, ext, used, maxChars });
  const text = lines.join("\n");
  return {
    text,
    included,
    dropped,
    estimatedTokens: Math.ceil(text.length / 4),
  };
}
