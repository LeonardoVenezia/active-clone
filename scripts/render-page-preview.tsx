// Genera una vista previa estática de una página json-render con el CSS real
// de la app, sin base de datos ni servidor. Sirve para revisar el renderer y
// para mostrarle a alguien cómo queda una especificación antes de publicarla.
//
//   pnpm exec tsx scripts/render-page-preview.tsx [salida.html]
//
// La página de ejemplo es el caso chico de stock (tests/render/fixture.ts).

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "tailwindcss";
import { PageRenderer } from "@/components/render/page-renderer";
import { type PageData, resolvePage } from "@/lib/render/resolve";
import { parsePageSpec } from "@/lib/render/spec";
import { stockPage } from "../tests/render/fixture";

const root = process.cwd();
const require = createRequire(resolve(root, "package.json"));

const data: PageData = {
  productos: {
    coleccion: "productos",
    total: 12,
    campos: [
      { name: "sku", type: "texto", required: true },
      { name: "stock", type: "numero", required: false },
      { name: "estado", type: "texto", required: false },
    ],
    filas: [
      {
        clave: "SKU-1042",
        valor: { sku: "SKU-1042", stock: 2, estado: "pendiente" },
        actualizado: "2026-12-16T12:00:00.000Z",
      },
      {
        clave: "SKU-2210",
        valor: { sku: "SKU-2210", stock: 0, estado: "reponer" },
        actualizado: "2026-12-16T12:05:00.000Z",
      },
      {
        clave: "SKU-3301",
        valor: { sku: "SKU-3301", stock: 1, estado: "pendiente" },
        actualizado: "2026-12-16T12:10:00.000Z",
      },
    ],
  },
};

const parsed = parsePageSpec(stockPage());
if (!parsed.ok) {
  throw new Error(
    `La página de ejemplo no valida: ${JSON.stringify(parsed.errores)}`
  );
}
const plan = resolvePage(parsed.spec, data);
const markup = renderToStaticMarkup(<PageRenderer plan={plan} />);

const CLASS_ATTR = /class="([^"]*)"/g;
const SPACES = /\s+/;

const candidates = [
  ...new Set(
    [...markup.matchAll(CLASS_ATTR)]
      .flatMap((m) => m[1].split(SPACES))
      .filter(Boolean)
  ),
];

/** Ruta real de un @import de CSS: tailwindcss, un paquete de node o un archivo relativo. */
function stylesheetPath(id: string, base: string): string {
  if (id === "tailwindcss") {
    return resolve(dirname(require.resolve("tailwindcss")), "../index.css");
  }
  if (id.startsWith(".") || isAbsolute(id)) {
    return resolve(base, id);
  }
  return require.resolve(id);
}

/** Carga un @import de CSS (la vista previa no anima: tw-animate-css se omite). */
// biome-ignore lint/suspicious/useAwait: el compilador de Tailwind espera una promesa
async function loadStylesheet(id: string, base: string) {
  if (id === "tw-animate-css") {
    return { path: id, base: root, content: "" };
  }
  const path = stylesheetPath(id, base);
  return { path, base: dirname(path), content: readFileSync(path, "utf8") };
}

async function main() {
  const compiler = await compile(
    readFileSync(resolve(root, "app/globals.css"), "utf8"),
    { base: root, loadStylesheet }
  );
  const css = compiler.build(candidates);

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${plan.titulo} | vista previa json-render</title>
<style>${css}</style>
</head>
<body class="bg-background text-foreground antialiased">
${markup}
</body>
</html>
`;

  const out = process.argv[2] ?? "/tmp/render-page-preview.html";
  writeFileSync(out, html);
  console.log(
    `Vista previa escrita en ${out} (${markup.length} bytes de markup)`
  );
}

main().catch((cause) => {
  console.error(cause);
  process.exit(1);
});
