import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/public/json-ld";
import { ARTICULOS, fechaLarga } from "@/content/recursos";
import { breadcrumbJsonLd, SITE_URL } from "@/lib/site";

const TITULO = "Recursos de automatización y agentes de IA";
const DESCRIPCION =
  "Guías sobre automatización de procesos en pymes, integraciones con Mercado Libre, Tiendanube y Mercado Pago, y conexión de agentes de IA por MCP.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/recursos" },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/recursos`,
    title: `${TITULO} | active-clone`,
    description: DESCRIPCION,
  },
};

export default function RecursosPage() {
  return (
    <div className="space-y-10">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Producto", path: "/producto" },
          { name: "Recursos", path: "/recursos" },
        ])}
      />
      <header className="space-y-4">
        <p className="font-medium text-brand text-sm">Recursos</p>
        <h1 className="text-balance font-semibold text-4xl tracking-tight">
          Guías para automatizar procesos sin romper lo que ya funciona
        </h1>
        <p className="text-lg text-muted-foreground">
          Material escrito para decidir qué automatizar, cómo se ve un workflow
          sano y cómo se conecta un agente de IA a procesos reales.
        </p>
      </header>
      <ul className="space-y-6">
        {ARTICULOS.map((articulo) => (
          <li className="border-border border-t pt-6" key={articulo.slug}>
            <p className="text-muted-foreground text-xs">
              {fechaLarga(articulo.publicado)} · {articulo.lectura} min de
              lectura
            </p>
            <h2 className="mt-2 font-semibold text-xl tracking-tight">
              <Link
                className="hover:text-brand"
                href={`/recursos/${articulo.slug}`}
              >
                {articulo.titulo}
              </Link>
            </h2>
            <p className="mt-2 text-muted-foreground text-sm">
              {articulo.resumen}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
