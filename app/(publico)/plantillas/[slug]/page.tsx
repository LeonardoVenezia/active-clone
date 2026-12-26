import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { CATALOGO, getPlantilla, resumen } from "@/lib/plantillas/catalogo";
import { contarPasos } from "@/lib/plantillas/formato";
import { breadcrumbJsonLd, SITE_NAME, SITE_URL } from "@/lib/site";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return CATALOGO.map((p) => ({ slug: p.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const plantilla = getPlantilla(slug);
  if (!plantilla) {
    return { title: "Plantilla no encontrada" };
  }
  return {
    title: `${plantilla.nombre} — plantilla de workflow para importar`,
    description: plantilla.descripcion,
    alternates: { canonical: `/plantillas/${plantilla.id}` },
    openGraph: {
      type: "article",
      url: `${SITE_URL}/plantillas/${plantilla.id}`,
      title: plantilla.nombre,
      description: plantilla.descripcion,
    },
  };
}

export default async function PlantillaPage({ params }: Params) {
  const { slug } = await params;
  const plantilla = getPlantilla(slug);
  if (!plantilla) {
    notFound();
  }
  const pasos = plantilla.nodos.filter((n) => n.type !== "trigger");

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16">
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Inicio", path: "/" },
            { name: "Plantillas", path: "/plantillas" },
            { name: plantilla.nombre, path: `/plantillas/${plantilla.id}` },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "HowTo",
            name: `Cómo armar ${plantilla.nombre.toLowerCase()} con un workflow`,
            description: plantilla.descripcion,
            inLanguage: "es-AR",
            totalTime: "PT10M",
            tool: plantilla.requisitos.map((r) => ({ "@type": "HowToTool", name: r })),
            step: pasos.map((paso, i) => ({
              "@type": "HowToStep",
              position: i + 1,
              name: paso.data.label || `Paso ${i + 1}`,
              text:
                typeof paso.data.config.actionType === "string"
                  ? `Paso ${paso.data.config.actionType}`
                  : `Paso ${i + 1}`,
            })),
          },
        ]}
      />

      <p className="text-muted-foreground text-sm">
        <Link className="hover:underline" href="/plantillas">
          Plantillas
        </Link>{" "}
        · {plantilla.categoria}
      </p>
      <h1 className="mt-3 font-semibold text-3xl tracking-tight">{plantilla.nombre}</h1>
      <p className="mt-4 text-muted-foreground">{plantilla.descripcion}</p>

      {plantilla.queHace.length > 0 && (
        <>
          <h2 className="mt-10 font-semibold text-2xl tracking-tight">Qué hace</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-muted-foreground">
            {plantilla.queHace.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-10 font-semibold text-2xl tracking-tight">
        Los {contarPasos(plantilla)} pasos
      </h2>
      <ol className="mt-4 space-y-3">
        {pasos.map((paso, i) => (
          <li key={paso.id} className="rounded-lg border p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">
                {i + 1}. {paso.data.label}
              </span>
              <span className="text-muted-foreground text-xs">
                {typeof paso.data.config.actionType === "string"
                  ? paso.data.config.actionType
                  : ""}
              </span>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-10 font-semibold text-2xl tracking-tight">Qué necesitás</h2>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-muted-foreground">
        {plantilla.requisitos.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h2 className="mt-10 font-semibold text-2xl tracking-tight">Cómo la usás</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-muted-foreground">
        <li>Descargá el archivo de la plantilla o entrá a tu cuenta.</li>
        <li>Importala: se crea el workflow con todos los pasos.</li>
        <li>Conectá tu bot de Telegram en los pasos que lo necesitan.</li>
        <li>Activalo y escribile al bot.</li>
      </ol>

      <div className="mt-8 flex flex-wrap gap-4">
        <Link
          className="rounded-md bg-foreground px-4 py-2 font-medium text-background text-sm"
          href="/login"
        >
          Entrar y usarla
        </Link>
        <a
          className="rounded-md border px-4 py-2 font-medium text-sm"
          href={`/api/plantillas/${plantilla.id}`}
        >
          Descargar el archivo
        </a>
      </div>

      <p className="mt-12 text-muted-foreground text-sm">
        Plantilla de {SITE_NAME}. No trae conexiones: cada cuenta conecta sus propias
        herramientas.
      </p>
    </main>
  );
}
