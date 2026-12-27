/**
 * Borrador contra publicado.
 *
 * El lienzo que alguien edita es el borrador. Lo que corren los disparadores
 * es la última versión publicada. Publicar copia el borrador a una versión
 * nueva; volver atrás copia una versión vieja al borrador (y publicarla es un
 * paso aparte, explícito).
 *
 * Un flujo sin versión publicada corre su borrador, igual que hoy: publicar
 * es una decisión, no algo que pasa solo.
 *
 * Este archivo es puro (sin base ni red) para poder probarlo solo.
 */

export type WorkflowGraph = {
  nodes: unknown[];
  edges: unknown[];
};

export type PublishedSnapshot = {
  id: string;
  version: number;
  nodes: unknown[];
  edges: unknown[];
  publishedAt?: Date | string | null;
};

export type WorkflowWithDraft = WorkflowGraph & {
  publishedVersionId?: string | null;
};

export type RunGraph = {
  nodes: unknown[];
  edges: unknown[];
  /** Versión que se va a correr, o null si corre el borrador. */
  versionId: string | null;
  version: number | null;
  source: "published" | "draft";
};

/**
 * Qué grafo corre este flujo. Publicado si hay versión publicada y existe;
 * si no, el borrador (comportamiento de siempre).
 */
export function graphForRun(
  workflow: WorkflowWithDraft,
  published: PublishedSnapshot | null | undefined
): RunGraph {
  if (
    workflow.publishedVersionId &&
    published &&
    published.id === workflow.publishedVersionId
  ) {
    return {
      nodes: published.nodes ?? [],
      edges: published.edges ?? [],
      versionId: published.id,
      version: published.version,
      source: "published",
    };
  }
  return {
    nodes: workflow.nodes ?? [],
    edges: workflow.edges ?? [],
    versionId: null,
    version: null,
    source: "draft",
  };
}

/** Número de la próxima versión: la más alta que exista, más uno. */
export function nextVersion(
  existing: Array<number | null | undefined>
): number {
  const numbers = existing.filter(
    (value): value is number =>
      typeof value === "number" && Number.isFinite(value)
  );
  return numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
}

/** JSON estable: mismo contenido, mismo texto, sin importar el orden de las claves. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

/**
 * ¿El borrador difiere de lo publicado? Es lo que habilita el cartel de
 * "cambios sin publicar". Sin versión publicada, no hay comparación: se
 * considera que hay algo para publicar.
 */
export function hasUnpublishedChanges(
  workflow: WorkflowGraph,
  published: PublishedSnapshot | null | undefined
): boolean {
  if (!published) {
    return true;
  }
  return (
    stableStringify(workflow.nodes ?? []) !==
      stableStringify(published.nodes ?? []) ||
    stableStringify(workflow.edges ?? []) !==
      stableStringify(published.edges ?? [])
  );
}

/**
 * Publicar exige un borrador con forma de flujo: un disparador y al menos un
 * paso de acción. Sin esto, publicar dejaría a los clientes con un flujo que
 * no puede correr.
 */
export function publishProblems(nodes: unknown[]): string[] {
  const list = Array.isArray(nodes)
    ? (nodes as Array<{ data?: { type?: string } }>)
    : [];
  const problems: string[] = [];
  const triggers = list.filter((node) => node?.data?.type === "trigger");
  const actions = list.filter((node) => node?.data?.type === "action");
  if (triggers.length === 0) {
    problems.push(
      "El flujo no tiene disparador: agregá uno antes de publicar."
    );
  }
  if (triggers.length > 1) {
    problems.push("El flujo tiene más de un disparador: dejá uno solo.");
  }
  if (actions.length === 0) {
    problems.push("El flujo no tiene ningún paso de acción.");
  }
  return problems;
}

/**
 * Qué decir en la pantalla de una corrida sobre la versión que corrió.
 * El botón Ejecutar del editor corre el borrador: si la pantalla no lo dice,
 * uno cree que está viendo lo que corren sus clientes.
 */
export function runVersionNotice(
  runVersion: number | null | undefined,
  publishedVersion: number | null | undefined
): { kind: "draft" | "published"; text: string } {
  if (runVersion == null) {
    return {
      kind: "draft",
      text:
        publishedVersion == null
          ? "Este flujo nunca se publicó: corriste el borrador."
          : "Corriste el borrador, no la versión publicada.",
    };
  }
  return { kind: "published", text: `Versión publicada ${runVersion}` };
}
