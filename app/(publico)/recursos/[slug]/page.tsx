import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/public/json-ld";
import {
  ARTICULOS,
  type Articulo,
  type Bloque,
  fechaLarga,
  getArticulo,
} from "@/content/recursos";
import { articleJsonLd, breadcrumbJsonLd, SITE_URL } from "@/lib/site";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return ARTICULOS.map((articulo) => ({ slug: articulo.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const articulo = getArticulo(slug);

  if (!articulo) {
    return { title: "Artículo no encontrado" };
  }

  return {
    title: articulo.titulo,
    description: articulo.descripcion,
    alternates: { canonical: `/recursos/${articulo.slug}` },
    openGraph: {
      type: "article",
      url: `${SITE_URL}/recursos/${articulo.slug}`,
      title: articulo.titulo,
      description: articulo.descripcion,
      publishedTime: articulo.publicado,
      modifiedTime: articulo.actualizado,
    },
  };
}

function BloqueContenido({ bloque }: { bloque: Bloque }) {
  if (bloque.tipo === "subtitulo") {
    return (
      <h2 className="mt-10 font-semibold text-2xl tracking-tight">
        {bloque.texto}
      </h2>
    );
  }

  if (bloque.tipo === "lista") {
    return (
      <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
        {bloque.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }

  if (bloque.tipo === "codigo") {
    return (
      <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-4 text-xs">
        <code>{bloque.texto}</code>
      </pre>
    );
  }

  return <p className="text-muted-foreground">{bloque.texto}</p>;
}

export default async function ArticuloPage({ params }: Params) {
  const { slug } = await params;
  const articulo: Articulo | undefined = getArticulo(slug);

  if (!articulo) {
    notFound();
  }

  return (
    <article className="space-y-6">
      <JsonLd
        data={[
          articleJsonLd(articulo),
          breadcrumbJsonLd([
            { name: "Recursos", path: "/recursos" },
            { name: articulo.titulo, path: `/recursos/${articulo.slug}` },
          ]),
        ]}
      />
      <header className="space-y-3">
        <p className="text-muted-foreground text-xs">
          {fechaLarga(articulo.publicado)} · {articulo.lectura} min de lectura
        </p>
        <h1 className="text-balance font-semibold text-3xl tracking-tight sm:text-4xl">
          {articulo.titulo}
        </h1>
        <p className="text-lg text-muted-foreground">{articulo.descripcion}</p>
      </header>
      <div className="space-y-4">
        {articulo.bloques.map((bloque, indice) => (
          <BloqueContenido bloque={bloque} key={`${bloque.tipo}-${indice}`} />
        ))}
      </div>
      <footer className="border-border border-t pt-6 text-sm">
        <Link
          className="text-muted-foreground hover:text-foreground"
          href="/recursos"
        >
          Volver a recursos
        </Link>
      </footer>
    </article>
  );
}
