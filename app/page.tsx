import type { Metadata } from "next";
import { headers } from "next/headers";
import ProjectsDashboard from "@/components/projects-dashboard";
import {
  DESCRIPCION,
  ProductoContenido,
  TITULO,
} from "@/components/public/producto-contenido";
import { SiteShell } from "@/components/public/site-shell";
import { auth } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/`,
    title: `${TITULO} | active-clone`,
    description: DESCRIPCION,
  },
};

/**
 * La home es pública para quien llega desde un buscador (la landing) y directa
 * al trabajo para quien ya tiene sesión: sus proyectos, sin pantalla intermedia.
 */
export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (session?.user && !session.user.isAnonymous) {
    return <ProjectsDashboard />;
  }

  return (
    <SiteShell>
      <ProductoContenido />
    </SiteShell>
  );
}
