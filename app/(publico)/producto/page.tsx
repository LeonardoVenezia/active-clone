import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/public/json-ld";
import {
  CAPACIDADES,
  FAQ_PRODUCTO,
  faqJsonLd,
  INTEGRACIONES,
  organizationJsonLd,
  SITE_URL,
  softwareApplicationJsonLd,
} from "@/lib/site";

const TITULO = "Automatización de procesos para pymes";
const DESCRIPCION =
  "Workflows visuales con nodos propios, base de datos por proyecto, páginas publicables e integraciones con Mercado Libre, Tiendanube, Mercado Pago y WhatsApp Business.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/producto" },
  openGraph: {
    type: "website",
    url: `${SITE_URL}/producto`,
    title: `${TITULO} | active-clone`,
    description: DESCRIPCION,
  },
};

const PASOS = [
  {
    titulo: "Se define el proceso",
    detalle:
      "Qué lo dispara, qué datos necesita, qué tiene que pasar en cada caso y dónde queda el resultado. Si falta una regla, se escribe antes de armar nada.",
  },
  {
    titulo: "Se arma el flujo",
    detalle:
      "Con el editor visual de nodos o con un agente conectado por MCP. Cada paso valida los datos que recibe y deja registro de lo que devolvió.",
  },
  {
    titulo: "Se conectan las cuentas",
    detalle:
      "Mercado Libre, Tiendanube, Mercado Pago, WhatsApp Business y el resto se conectan por OAuth o con credenciales propias, cifradas por empresa.",
  },
  {
    titulo: "Se activa y se mira el historial",
    detalle:
      "El flujo corre por evento, por horario o a pedido. Cada corrida queda con estado, duración, entrada y salida por paso.",
  },
];

export default function ProductoPage() {
  return (
    <article className="space-y-14">
      <JsonLd
        data={[
          organizationJsonLd(),
          softwareApplicationJsonLd(),
          faqJsonLd(FAQ_PRODUCTO),
        ]}
      />

      <header className="space-y-5">
        <p className="font-medium text-brand text-sm">
          Automatización por workflows
        </p>
        <h1 className="text-balance font-semibold text-4xl tracking-tight sm:text-5xl">
          Los procesos repetitivos de tu empresa, corriendo solos y con registro
        </h1>
        <p className="text-lg text-muted-foreground">
          active-clone conecta tus sistemas en flujos de pasos: Mercado Libre,
          Tiendanube, Mercado Pago, WhatsApp Business, facturación y logística.
          Cada proyecto tiene su propia base de datos, puede publicar sus
          propias páginas y expone una API MCP para que un agente de IA arme y
          ejecute workflows.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Link
            className="rounded-md bg-brand px-4 py-2 font-medium text-brand-foreground text-sm"
            href="/login"
          >
            Entrar a la app
          </Link>
          <Link
            className="rounded-md border border-border px-4 py-2 font-medium text-sm transition-colors hover:bg-muted"
            href="/agentes"
          >
            Ver la API para agentes
          </Link>
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">Qué es</h2>
        <p className="text-muted-foreground">
          Es una herramienta general de automatización. Un workflow es una
          secuencia de pasos con un disparador: un pedido nuevo, un pago
          acreditado, un horario, un botón o una llamada desde un agente. Cada
          paso hace una cosa, recibe datos del paso anterior y devuelve un
          resultado que el siguiente puede usar.
        </p>
        <p className="text-muted-foreground">
          Lo que distingue a active-clone de un conector entre apps es que los
          pasos propios alcanzan para que el flujo haga el trabajo completo:
          guardar y consultar datos del proyecto, calcular con fórmulas, cruzar
          dos listas, repetir por cada ítem, pedir aprobación a una persona y
          publicar una página que llama al propio workflow.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">Para quién es</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-border p-5">
            <h3 className="font-medium">Empresas chicas y medianas</h3>
            <p className="mt-2 text-muted-foreground text-sm">
              Equipos de Argentina y LatAm que venden por Mercado Libre,
              Tiendanube o WhatsApp y tienen el stock, los pedidos y la
              facturación repartidos en sistemas que no se hablan entre sí.
            </p>
          </div>
          <div className="rounded-lg border border-border p-5">
            <h3 className="font-medium">Equipos técnicos con agentes</h3>
            <p className="mt-2 text-muted-foreground text-sm">
              Quien ya tiene un agente de IA funcionando y necesita darle manos:
              ejecutar procesos, leer resultados y publicar páginas sin
              construir la automatización desde cero.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Qué podés armar
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {CAPACIDADES.map((capacidad) => (
            <li
              className="rounded-lg border border-border p-5"
              key={capacidad.titulo}
            >
              <h3 className="font-medium">{capacidad.titulo}</h3>
              <p className="mt-2 text-muted-foreground text-sm">
                {capacidad.detalle}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">Integraciones</h2>
        <p className="text-muted-foreground">
          Las integraciones propias están pensadas para el mercado local. El
          catálogo de Composio suma las apps de uso general, y el paso de HTTP
          Request cubre cualquier API que no esté en ninguna de las dos listas.
        </p>
        <ul className="flex flex-wrap gap-2">
          {INTEGRACIONES.map((integracion) => (
            <li
              className="rounded-md border border-border px-2.5 py-1 text-sm"
              key={integracion}
            >
              {integracion}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Cómo se arma un workflow
        </h2>
        <ol className="space-y-4">
          {PASOS.map((paso, indice) => (
            <li className="flex gap-4" key={paso.titulo}>
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-border font-medium text-xs">
                {indice + 1}
              </span>
              <div>
                <h3 className="font-medium">{paso.titulo}</h3>
                <p className="mt-1 text-muted-foreground text-sm">
                  {paso.detalle}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Datos y páginas
        </h2>
        <p className="text-muted-foreground">
          El nodo Datos le da a cada proyecto sus colecciones y sus variables:
          lo que el flujo guarda queda disponible para la próxima corrida y para
          las páginas. El nodo Frontend publica una página armada con
          componentes cerrados que no tiene lógica propia: muestra datos y llama
          al workflow. Si el proceso cambia, cambia el flujo, no la página.
        </p>
        <p className="text-muted-foreground">
          El nodo de aprobación humana es la pieza que hace usable todo esto en
          procesos con dinero o con clientes: el flujo se frena, alguien aprueba
          o rechaza, y la corrida sigue con esa decisión registrada.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold text-2xl tracking-tight">
          Preguntas frecuentes
        </h2>
        <dl className="space-y-5">
          {FAQ_PRODUCTO.map((item) => (
            <div key={item.question}>
              <dt className="font-medium">{item.question}</dt>
              <dd className="mt-1 text-muted-foreground text-sm">
                {item.answer}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-lg border border-border bg-muted/40 p-6">
        <h2 className="font-semibold text-xl tracking-tight">
          ¿Tenés un proceso que se repite todas las semanas?
        </h2>
        <p className="mt-2 text-muted-foreground text-sm">
          El primer paso es escribirlo: qué lo dispara, qué datos necesita y qué
          tiene que pasar en cada caso. Con eso se puede armar el flujo.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            className="rounded-md bg-brand px-4 py-2 font-medium text-brand-foreground text-sm"
            href="/login"
          >
            Entrar a la app
          </Link>
          <Link
            className="rounded-md border border-border px-4 py-2 font-medium text-sm transition-colors hover:bg-background"
            href="/recursos/que-automatizar-primero-en-una-pyme"
          >
            Qué automatizar primero
          </Link>
        </div>
      </section>
    </article>
  );
}
