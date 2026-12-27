import type { Metadata } from "next";
import { headers } from "next/headers";
import CompaniesDashboard from "@/components/companies-dashboard";
import {
  DESCRIPCION,
  ProductoContenido,
  TITULO,
} from "@/components/public/producto-contenido";
import { SiteShell } from "@/components/public/site-shell";
import { auth } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";

// La home decide entre landing y panel según la sesión: no puede servirse
// desde una copia prerenderizada sin cookies, o se ve la landing y después
// el panel.
export const dynamic = "force-dynamic";
export const revalidate = 0;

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
 * al trabajo para quien ya tiene sesión: sus empresas, sin pantalla intermedia.
 * La lista de proyectos vive en /projects y se llega desde la navegacion: el
 * home no cambia sin que lo decida Leo.
 */
export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (session?.user && !session.user.isAnonymous) {
    return <CompaniesDashboard />;
  }

  return (
    <SiteShell>
      <ProductoContenido />
    </SiteShell>
  );
}
