import type { MetadataRoute } from "next";
import { ARTICULOS } from "@/content/recursos";
import { CATALOGO } from "@/lib/plantillas/catalogo";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const hoy = new Date();

  return [
    {
      url: `${SITE_URL}/`,
      lastModified: hoy,
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${SITE_URL}/agentes`,
      lastModified: hoy,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/recursos`,
      lastModified: hoy,
      changeFrequency: "weekly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/plantillas`,
      lastModified: hoy,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...CATALOGO.map((plantilla) => ({
      url: `${SITE_URL}/plantillas/${plantilla.id}`,
      lastModified: hoy,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...ARTICULOS.map((articulo) => ({
      url: `${SITE_URL}/recursos/${articulo.slug}`,
      lastModified: new Date(articulo.actualizado),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
