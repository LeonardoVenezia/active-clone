export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://active-clone.vercel.app"
).replace(/\/+$/, "");

export const SITE_NAME = "active-clone";

export const SITE_TITLE =
  "active-clone — automatización de procesos con workflows y agentes de IA";

export const SITE_DESCRIPTION =
  "Herramienta de automatización por workflows para pymes de Argentina y LatAm: nodos propios, base de datos por proyecto, páginas publicables y una API MCP para agentes de IA.";

export const PUBLIC_NAV = [
  { href: "/producto", label: "Producto" },
  { href: "/agentes", label: "Agentes" },
  { href: "/recursos", label: "Recursos" },
] as const;

export const INTEGRACIONES = [
  "Mercado Libre",
  "Tiendanube",
  "Mercado Pago",
  "WhatsApp Business",
  "VTEX",
  "ARCA",
  "Xubio",
  "Alegra",
  "Correo Argentino",
  "Envíopack",
  "Zipnova",
  "Stripe",
  "Google Sheets",
  "Gmail",
  "Slack",
  "Notion",
  "Linear",
  "GitHub",
  "Resend",
] as const;

export const CAPACIDADES = [
  {
    titulo: "Nodos propios, no solo conectores",
    detalle:
      "Datos, Fórmula, Unir, Loop, pasos de IA, HTTP Request y aprobación humana. El flujo guarda estado, calcula, cruza listas y espera a que alguien apruebe.",
  },
  {
    titulo: "Base de datos por proyecto",
    detalle:
      "Cada empresa tiene sus colecciones y sus variables. Los pasos leen y escriben ahí, y las páginas muestran esos datos sin lógica propia.",
  },
  {
    titulo: "Páginas publicables",
    detalle:
      "El nodo Frontend publica una página armada con componentes cerrados: formularios que llaman al workflow y muestran lo que devuelve.",
  },
  {
    titulo: "Integraciones locales",
    detalle:
      "Mercado Libre, Tiendanube, Mercado Pago, VTEX, ARCA, Xubio, Alegra, Envíopack, Zipnova, Correo Argentino y WhatsApp Business, más el catálogo de Composio.",
  },
  {
    titulo: "Política de errores por paso",
    detalle:
      "Cada nodo decide si frena el flujo o sigue. El historial guarda entrada, salida y error de cada paso, con la duración de cada uno.",
  },
  {
    titulo: "Superficie MCP para agentes",
    detalle:
      "Un agente de afuera puede listar workflows, ejecutarlos, leer el historial, tocar los datos del proyecto y publicar páginas.",
  },
] as const;

export const FAQ_PRODUCTO = [
  {
    question: "¿Qué es active-clone?",
    answer:
      "Es una herramienta de automatización por workflows. Armás un flujo de pasos que conecta tus sistemas, se dispara solo o a pedido, y deja registro de cada corrida. Además de conectar servicios, tiene nodos propios: base de datos del proyecto, fórmulas, uniones de ramas, loops, pasos de IA y páginas publicables.",
  },
  {
    question: "¿Para quién está pensado?",
    answer:
      "Para empresas chicas y medianas de Argentina y LatAm que ya trabajan con Mercado Libre, Tiendanube, Mercado Pago o WhatsApp Business y quieren que esos sistemas se hablen. También para equipos técnicos que quieren darle manos a un agente de IA a través de MCP.",
  },
  {
    question: "¿Necesito saber programar?",
    answer:
      "Para usar la app, no: los workflows se arman con un editor visual de nodos y formularios. Para conectarte por MCP sí hace falta un agente o un cliente MCP configurado de tu lado, con una API key de tu cuenta.",
  },
  {
    question: "¿Con qué servicios se conecta?",
    answer: `Integraciones propias con ${INTEGRACIONES.slice(0, 11).join(", ")}. Además, el catálogo de Composio suma Google Sheets, Gmail, Slack, Notion, Linear, GitHub, Stripe y varios cientos de apps más, y hay un paso de HTTP Request para cualquier API que no esté en la lista.`,
  },
  {
    question: "¿Dónde queda mi información?",
    answer:
      "En una base Postgres administrada, con los datos de cada empresa separados del resto. Los workflows entran en el alcance de una empresa y las credenciales de las integraciones se guardan cifradas.",
  },
  {
    question: "¿Cuánto cuesta?",
    answer:
      "Todavía no hay precio público. El producto está en desarrollo activo y los primeros casos se acuerdan uno por uno según qué procesos haya que automatizar.",
  },
] as const;

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/logo.png`,
    description: SITE_DESCRIPTION,
    areaServed: ["AR", "LATAM"],
  };
}

export function softwareApplicationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Workflow automation",
    operatingSystem: "Web",
    url: `${SITE_URL}/producto`,
    description: SITE_DESCRIPTION,
    inLanguage: "es-AR",
    featureList: CAPACIDADES.map((c) => c.titulo),
  };
}

export function faqJsonLd(
  items: readonly { question: string; answer: string }[]
) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

export function breadcrumbJsonLd(
  items: readonly { name: string; path: string }[]
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

export function articleJsonLd(article: {
  slug: string;
  titulo: string;
  descripcion: string;
  publicado: string;
  actualizado: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.titulo,
    description: article.descripcion,
    inLanguage: "es-AR",
    datePublished: article.publicado,
    dateModified: article.actualizado,
    mainEntityOfPage: `${SITE_URL}/recursos/${article.slug}`,
    author: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
  };
}
