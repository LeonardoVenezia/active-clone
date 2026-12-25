import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/public/json-ld";
import { breadcrumbJsonLd, organizationJsonLd, SITE_URL } from "@/lib/site";

const TITULO = "MCP: conectá tu agente de IA a workflows reales";
const DESCRIPCION =
  "Servidor MCP sobre JSON-RPC 2.0 para que un agente de IA arme, ejecute y audite workflows: diez herramientas, API key por cuenta y alcance por empresa.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/agentes" },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/agentes`,
    title: `${TITULO} | active-clone`,
    description: DESCRIPCION,
  },
};

const HERRAMIENTAS = [
  [
    "catalogo_componentes",
    "Lista los componentes disponibles para armar una página.",
  ],
  ["datos_definir_campos", "Define los campos de una colección del proyecto."],
  ["datos_guardar", "Guarda un registro en la base del proyecto."],
  ["datos_listar", "Lista registros con filtros y límite."],
  ["datos_obtener", "Trae un registro por su identificador."],
  [
    "workflow_listar",
    "Lista los workflows de la empresa a los que la clave tiene acceso.",
  ],
  [
    "workflow_ejecutar",
    "Ejecuta un workflow y devuelve el identificador de la corrida.",
  ],
  ["workflow_historial", "Lee las últimas corridas y el detalle de cada paso."],
  [
    "pagina_publicar",
    "Publica una página generada con el catálogo de componentes.",
  ],
  ["pagina_leer", "Lee la página publicada de un workflow."],
] as const;

const LIMITES = [
  "Cada pedido es independiente: no hay sesión ni streaming en esta versión.",
  "El alcance es por clave y por empresa; no hay claves de solo lectura todavía.",
  "Los payloads grandes del historial vuelven recortados, con el total aparte.",
  "Los nombres y descripciones de las herramientas están en español.",
];

export default function AgentesPage() {
  return (
    <article className="space-y-14">
      <JsonLd
        data={[
          organizationJsonLd(),
          breadcrumbJsonLd([
            { name: "Producto", path: "/producto" },
            { name: "Agentes", path: "/agentes" },
          ]),
        ]}
      />
      <header className="space-y-5">
        <p className="font-medium text-brand text-sm">Model Context Protocol</p>
        <h1 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
          Tu agente de IA ejecuta workflows, no solo los describe
        </h1>
        <p className="text-lg text-muted-foreground">
          active-clone expone un servidor MCP sobre JSON-RPC 2.0. Un agente
          puede listar workflows, ejecutarlos, leer cómo terminó cada paso,
          tocar los datos del proyecto y publicar páginas. Todo con una API key
          de la cuenta y el alcance de una empresa.
        </p>
      </header>
      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">Qué es MCP</h2>
        <p className="text-muted-foreground">
          El Model Context Protocol es un protocolo abierto para que un modelo
          descubra y use herramientas externas. El servidor publica cada
          herramienta con nombre, descripción y esquema de parámetros; el
          cliente las lista, elige una y recibe el resultado. La descripción es
          lo que el modelo lee para decidir cuándo usarla, y por eso importa
          tanto como el código.
        </p>
        <p className="text-muted-foreground">
          La diferencia con una función suelta es el alcance: un servidor MCP
          agrupa las herramientas de un sistema, con su autenticación y sus
          límites, y el agente las ve como un conjunto coherente.
        </p>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Cómo se conecta
        </h2>
        <p className="text-muted-foreground">
          El endpoint es{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-sm">
            POST /api/mcp
          </code>{" "}
          sobre HTTP, sin sesión ni SSE. Se autentica con una API key de la
          cuenta en el encabezado{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-sm">
            Authorization: Bearer
          </code>
          . La empresa sale de la membresía de la cuenta, nunca del cuerpo del
          pedido; si la cuenta pertenece a más de una, se elige con el
          encabezado{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-sm">
            X-empresa
          </code>
          .
        </p>
        <pre className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-4 text-xs">
          <code>{`POST /api/mcp
Authorization: Bearer wfb_...
Content-Type: application/json

{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}

{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}

{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{
  "name":"workflow_ejecutar",
  "arguments":{"workflowId":"wf_123","entrada":{"sku":"A-1"}}
}}`}</code>
        </pre>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Las diez herramientas
        </h2>
        <dl className="divide-y divide-border rounded-lg border border-border">
          {HERRAMIENTAS.map(([nombre, detalle]) => (
            <div
              className="flex flex-col gap-1 p-4 sm:flex-row sm:gap-6"
              key={nombre}
            >
              <dt className="font-mono text-sm sm:w-56 sm:shrink-0">
                {nombre}
              </dt>
              <dd className="text-muted-foreground text-sm">{detalle}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Para qué sirve en la práctica
        </h2>
        <p className="text-muted-foreground">
          Un agente recibe un pedido en el chat de la empresa, entiende qué hay
          que hacer y llama al workflow que corresponde: reponer stock, generar
          la etiqueta, conciliar los pagos del día. Después consulta el
          historial y responde con el resultado real de la corrida, no con una
          suposición. Si el proceso necesita datos nuevos, los guarda en la base
          del proyecto con las herramientas de datos.
        </p>
        <p className="text-muted-foreground">
          La lógica queda en el workflow, no en el prompt. Eso hace que el
          resultado sea auditable: se puede reconstruir qué pasó, con qué
          entrada y en qué paso falló, sin depender de lo que el modelo
          recuerde.
        </p>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Límites de la versión actual
        </h2>
        <ul className="list-disc space-y-2 pl-5 text-muted-foreground text-sm">
          {LIMITES.map((limite) => (
            <li key={limite}>{limite}</li>
          ))}
        </ul>
        <p className="text-muted-foreground text-sm">
          Una API key tiene la misma autoridad que la cuenta que la generó: si
          un workflow mueve dinero, un agente con esa clave puede dispararlo. La
          recomendación es una clave por agente y rotarla cuando cambia de
          manos.
        </p>
      </section>
      <section className="rounded-lg border border-border bg-muted/40 p-6">
        <h2 className="font-semibold text-xl tracking-tight">Cómo probarlo</h2>
        <p className="mt-2 text-muted-foreground text-sm">
          Necesitás una cuenta y una API key. La clave se genera en la app, en
          el menú de usuario, y sirve para cualquier cliente MCP.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            className="rounded-md bg-brand px-4 py-2 font-medium text-brand-foreground text-sm"
            href="/login"
          >
            Entrar a generar una clave
          </Link>
          <Link
            className="rounded-md border border-border px-4 py-2 font-medium text-sm transition-colors hover:bg-background"
            href="/recursos/mcp-como-un-agente-ejecuta-un-workflow"
          >
            Leer la guía técnica
          </Link>
        </div>
      </section>
    </article>
  );
}
