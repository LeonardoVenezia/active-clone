import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const PRIVATE_PATHS = [
  "/api/",
  "/login",
  "/reset-password",
  "/forgot-password",
  "/workflows",
  "/history",
  "/connections",
  "/companies",
  "/org",
  "/frontend/",
  "/demo-leo",
  "/chat",
  "/new-workflow",
  "/mail-flow",
];

const BUSCADORES_DE_RESPUESTA = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Googlebot",
  "Googlebot-Image",
  "Bingbot",
  "Applebot",
];

/**
 * Los previews de Vercel comparten URL propia por rama: si se indexan, compiten
 * con producción por el mismo contenido. Solo producción se deja rastrear.
 */
function esProduccion() {
  if (process.env.VERCEL_ENV) {
    return process.env.VERCEL_ENV === "production";
  }
  return process.env.NODE_ENV === "production";
}

export default function robots(): MetadataRoute.Robots {
  if (!esProduccion()) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
      sitemap: `${SITE_URL}/sitemap.xml`,
    };
  }

  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
      ...BUSCADORES_DE_RESPUESTA.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: PRIVATE_PATHS,
      })),
      // GPTBot y ClaudeBot entrenan modelos: el contenido público se deja leer.
      { userAgent: "GPTBot", allow: "/", disallow: PRIVATE_PATHS },
      { userAgent: "ClaudeBot", allow: "/", disallow: PRIVATE_PATHS },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
