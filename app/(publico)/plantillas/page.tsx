import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { CATALOGO, resumen } from "@/lib/plantillas/catalogo";
import { breadcrumbJsonLd, SITE_NAME, SITE_URL } from "@/lib/site";

const TITULO = "Plantillas de automatización listas para importar";
const DESCRIPCION =
  "Plantillas de workflows que hicimos nosotros y podés importar en tu cuenta: gastos por Telegram, y las que siguen. Cada una viene con sus pasos, sus requisitos y el archivo para importarla.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/plantillas" },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/plantillas`,
    title: TITULO,
    description: DESCRIPCION,
  },
};

export default function PlantillasPage() {
  const plantillas = CATALOGO.map(resumen);
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Inicio", path: "/" },
            { name: "Plantillas", path: "/plantillas" },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: TITULO,
            itemListElement: plantillas.map((p, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: `${SITE_URL}/plantillas/${p.id}`,
              name: p.nombre,
            })),
          },
        ]}
      />
      <h1 className="font-semibold text-3xl tracking-tight">{TITULO}</h1>
      <p className="mt-4 text-muted-foreground">{DESCRIPCION}</p>

      <ul className="mt-10 space-y-6">
        {plantillas.map((p) => (
          <li key={p.id} className="rounded-lg border p-6">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-medium text-xl">
                <Link className="hover:underline" href={`/plantillas/${p.id}`}>
                  {p.nombre}
                </Link>
              </h2>
              <span className="text-muted-foreground text-sm">
                {p.pasos} pasos · {p.categoria}
              </span>
            </div>
            <p className="mt-2 text-muted-foreground">{p.descripcion}</p>
          </li>
        ))}
      </ul>

      <p className="mt-12 text-muted-foreground text-sm">
        {SITE_NAME} publica sólo plantillas propias: no hay plantillas de usuarios en este
        catálogo.
      </p>
    </main>
  );
}
