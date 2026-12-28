/**
 * Chequeo de imports de los plugins.
 *
 * Existe por un error que se repitio cuatro veces: un step importaba
 * `XCredentials` desde `../api`, cuando ese tipo vive en `../credentials`. El
 * compilador lo agarra, pero recien en el carril de push, y cada vez costo un
 * fixup. Esto lo agarra antes de exportar el parche.
 *
 * Reglas:
 * 1. Todo lo que un step importa de un archivo del repo tiene que existir como
 *    export en ese archivo.
 * 2. En un step, cualquier tipo terminado en `Credentials` sale de
 *    `../credentials`.
 * 3. Los archivos generados (`lib/types/integration.ts`) y los paquetes se
 *    saltean.
 *
 * Es .mjs a proposito: corre igual con `node` en cualquier lado, sin tsx y sin
 * que el formato de modulo del repo lo cambie.
 *
 * Uso: pnpm check:plugin-imports (desde la raiz del repo)
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = process.cwd();
const PLUGINS = join(ROOT, "plugins");

if (!existsSync(PLUGINS)) {
  console.error(
    `check-plugin-imports: no encuentro ${PLUGINS}. Correlo desde la raiz del repo (pnpm check:plugin-imports).`
  );
  process.exit(2);
}

const NAMED = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+"([^"]+)"/g;
const EXPORTED =
  /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|var|class|type|interface|enum)\s+([A-Za-z0-9_$]+)|export\s+(?:type\s+)?\{([^}]*)\}/g;

function read(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (full.endsWith(".ts") || full.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function resolveSpec(spec, from) {
  if (spec.startsWith("node:") || !spec.startsWith(".")) {
    return null;
  }
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
    if (read(candidate) !== null) {
      return candidate;
    }
  }
  return "MISSING";
}

function exportsOf(path) {
  const body = read(path) ?? "";
  const names = new Set();
  for (const match of body.matchAll(EXPORTED)) {
    if (match[1]) {
      names.add(match[1]);
    }
    if (match[2]) {
      for (const part of match[2].split(",")) {
        const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]?.trim();
        if (name) {
          names.add(name);
        }
      }
    }
  }
  if (body.includes("export *")) {
    names.add("*");
  }
  return names;
}

function lineOf(body, index) {
  return body.slice(0, index).split("\n").length;
}

const problems = [];
const files = walk(PLUGINS);

for (const file of files) {
  const body = read(file);
  if (body === null) {
    continue;
  }
  const isStep = /[\\/]steps[\\/][^\\/]+\.ts$/.test(file);

  for (const match of body.matchAll(NAMED)) {
    const [, typeOnly, rawNames, spec] = match;
    const target = resolveSpec(spec, file);
    if (target === null) {
      continue;
    }
    const where = relative(ROOT, file);
    const line = lineOf(body, match.index ?? 0);
    if (target === "MISSING") {
      problems.push({ file: where, line, message: `el archivo ${spec} no existe` });
      continue;
    }
    const exported = exportsOf(target);
    for (const rawName of rawNames.split(",")) {
      const declaredAsType =
        Boolean(typeOnly) || /^\s*type\s+/.test(rawName) || /^[A-Z]/.test(rawName.trim());
      const name = rawName.replace(/^\s*type\s+/, "").trim().split(/\s+as\s+/)[0]?.trim();
      if (!name) {
        continue;
      }
      if (!exported.has(name) && !exported.has("*")) {
        problems.push({
          file: where,
          line,
          message: `"${name}" no esta exportado en ${spec} (${relative(ROOT, target)})`,
        });
      }
      if (isStep && declaredAsType && /Credentials$/.test(name) && !spec.endsWith("credentials")) {
        problems.push({
          file: where,
          line,
          message: `"${name}" tiene que importarse de "../credentials", no de "${spec}"`,
        });
      }
    }
  }
}

if (problems.length > 0) {
  console.error(`\ncheck-plugin-imports: ${problems.length} problema(s)\n`);
  for (const problem of problems) {
    console.error(`  ${problem.file}:${problem.line}  ${problem.message}`);
  }
  console.error("");
  process.exit(1);
}

console.log(`check-plugin-imports: ${files.length} archivos de plugins, sin problemas`);
