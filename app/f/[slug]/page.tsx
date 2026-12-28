import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PublicGate } from "@/components/render/public-gate";
import { PublicPage } from "@/components/render/public-page";
import { auth } from "@/lib/auth";
import { esMiembro } from "@/lib/recursos/acceso-publico";
import { pasoLaClave, publicacionPorSlug } from "@/lib/recursos/publicacion";
import { decideAccess } from "@/lib/recursos/referencias";

/**
 * La URL propia de un frontend publicado: /f/<slug>.
 *
 * El servidor decide con la publicación, nunca con el pedido: si la página no
 * existe o está despublicada, si pide clave, si es sólo para miembros. Lo que
 * la persona ve cuando no puede entrar es una pantalla en castellano que dice
 * qué pasa y qué hacer.
 */

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const publicacion = await publicacionPorSlug(slug);
  return { title: publicacion ? publicacion.nombre : "Página no publicada" };
}

export default async function PaginaPublicada({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const publicacion = await publicacionPorSlug(slug);
  // Despublicada o inexistente: 404 de verdad, con la pantalla que lo explica.
  if (!publicacion?.spec) {
    notFound();
  }
  const session = await auth.api.getSession({ headers: await headers() });
  const signedIn = !!session?.user && !session.user.isAnonymous;
  const member =
    signedIn && session?.user
      ? await esMiembro(session.user.id, publicacion.organizacionId)
      : false;
  const claveOk =
    publicacion.access === "clave"
      ? await pasoLaClave(publicacion.frontendId, publicacion.passwordHash)
      : false;
  const decision = decideAccess({
    access: publicacion.access,
    published: true,
    signedIn,
    member,
    claveOk,
  });
  if (!decision.ok) {
    return (
      <PublicGate
        nombre={publicacion.nombre}
        organizacion={publicacion.organizacion}
        pantalla={decision.pantalla}
        slug={slug}
      />
    );
  }
  return <PublicPage slug={slug} />;
}
