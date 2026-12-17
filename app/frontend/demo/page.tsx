import { notFound } from "next/navigation";
import { PageRenderer } from "@/components/render/page-renderer";
import { demoData, demoPage } from "@/lib/render/demo";
import { resolvePage } from "@/lib/render/resolve";
import { parsePageSpec } from "@/lib/render/spec";

/**
 * Vista de ejemplo de una página json-render, para mirar el renderer en un
 * preview sin tocar la base (las herramientas de datos quedan apagadas).
 *
 * Sólo existe en previews: en producción y en local responde 404. La
 * especificación y los datos son ficticios (lib/render/demo.ts).
 */

export const dynamic = "force-dynamic";

export default function DemoPage() {
  if (process.env.VERCEL_ENV !== "preview") {
    notFound();
  }
  const parsed = parsePageSpec(demoPage());
  if (!parsed.ok) {
    notFound();
  }
  const plan = resolvePage(parsed.spec, demoData());
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="border-warning/40 border-b bg-warning/10 px-4 py-2 text-center text-warning-foreground text-xs">
        Vista de ejemplo: página generada por un agente por MCP, con datos
        ficticios. Los botones no ejecutan nada acá.
      </div>
      <PageRenderer plan={plan} />
    </main>
  );
}
