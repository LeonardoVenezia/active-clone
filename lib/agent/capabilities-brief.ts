import "server-only";
import { connectionStatuses } from "@/lib/agent/capabilities";
import {
  type AppFacts,
  assembleBrief,
  detectApps,
  type KnownApp,
} from "@/lib/agent/capabilities-match";
import { listNativeApps } from "@/lib/integrations/directory";

/** Apps externas que el producto conoce por nombre y se buscan en vivo en Composio. */
const EXTERNAL_APPS: KnownApp[] = [
  { id: "gmail", name: "Gmail", aliases: ["correo de google"] },
  { id: "outlook", name: "Outlook", aliases: ["hotmail", "microsoft"] },
  {
    id: "googlesheets",
    name: "Google Sheets",
    aliases: ["sheets", "planilla", "planilla de calculo", "hoja de calculo"],
  },
  {
    id: "googledocs",
    name: "Google Docs",
    aliases: ["docs", "documento de google"],
  },
  { id: "googledrive", name: "Google Drive", aliases: ["drive"] },
  { id: "notion", name: "Notion" },
  { id: "airtable", name: "Airtable" },
  { id: "hubspot", name: "HubSpot" },
  { id: "jira", name: "Jira" },
];

export const BUILT_IN_STEPS = [
  "Manual",
  "Schedule",
  "Webhook",
  "HTTP Request",
  "Condition",
  "Loop",
  "Fórmula",
  "Datos",
  "Unir",
  "Frontend",
  "IA",
];

/**
 * Resumen de capacidades del pedido: apps mencionadas, lo que puede hacer cada
 * una y si están conectadas. Reemplaza al catálogo completo en el prompt.
 */
type NativeApp = ReturnType<typeof listNativeApps>[number];

function connectHow(app: NativeApp | undefined): string | undefined {
  if (app?.connect.kind === "oauth") {
    return "se conecta con un clic";
  }
  if (app?.formFields?.length) {
    return `se conecta en Conexiones con: ${app.formFields.map((f) => f.label).join(", ")}`;
  }
  return;
}

export async function buildCapabilitiesBrief(input: {
  userId: string;
  requestText: string;
  maxChars?: number;
}): Promise<{ text: string; apps: string[]; estimatedTokens: number }> {
  const native = listNativeApps().map((a) => ({
    id: String(a.id),
    name: a.name,
    aliases: [a.name.toLowerCase()],
  }));
  const mentioned = detectApps(input.requestText, [
    ...native,
    ...EXTERNAL_APPS,
  ]);
  const nativeIds = new Set(native.map((a) => a.id));
  const nativeMentioned = mentioned.filter((id) => nativeIds.has(id));
  const externalMentioned = mentioned.filter((id) => !nativeIds.has(id));
  const statuses: Record<string, AppFacts["status"]> = nativeMentioned.length
    ? await connectionStatuses(input.userId, nativeMentioned).catch(
        () => ({}) as Record<string, AppFacts["status"]>
      )
    : {};
  const apps: AppFacts[] = nativeMentioned.map((id) => {
    const app = listNativeApps().find((a) => String(a.id) === id);
    return {
      id,
      name: app?.name ?? id,
      actions: (app?.actions ?? []).map(String),
      triggers: (app?.triggers ?? []).map(String),
      status: statuses[id] ?? "check_failed",
      how: connectHow(app),
      description: app?.description,
    };
  });
  const brief = assembleBrief({
    apps,
    external: externalMentioned,
    builtInSteps: BUILT_IN_STEPS,
    maxChars: input.maxChars,
  });
  return {
    text: brief.text,
    apps: brief.included,
    estimatedTokens: brief.estimatedTokens,
  };
}
