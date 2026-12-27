/**
 * Reintentar desde el paso que falló, sin volver a correr lo anterior.
 *
 * La corrida original dejó guardado, por cada paso, qué entró y qué salió.
 * Con eso se arma el estado previo: los pasos que ya habían salido bien se
 * dan por hechos y sus salidas quedan disponibles como datos; el motor
 * arranca en el paso que falló.
 *
 * Función pura: recibe los logs y devuelve el plan. No toca la base.
 */

export type ResumeLog = {
  nodeId: string;
  nodeName: string;
  status: "pending" | "running" | "success" | "error" | "waiting_approval";
  output: unknown;
  startedAt: Date | string;
};

export type PriorOutput = { label: string; data: unknown };

export type ResumePlan =
  | {
      ok: true;
      /** Paso por el que arranca la nueva corrida (siempre un nodo de primer nivel). */
      fromNodeId: string;
      /** Nodo del log que falló (puede ser un paso interno de un Loop). */
      failedLogNodeId: string;
      /** Salidas de los pasos que ya habían terminado bien. */
      priorOutputs: Record<string, PriorOutput>;
      /** true cuando el paso que falló está dentro de un Loop: se repite el Loop entero. */
      repeatsLoopItems: boolean;
      /** Cuántos ítems del Loop ya se habían procesado antes de la falla. */
      processedLoopItems?: number;
    }
  | { ok: false; reason: string };

/** "abc#3.step-1" → "abc": el nodo de primer nivel al que pertenece un paso interno. */
export function topLevelNodeId(nodeId: string): string {
  const hash = nodeId.indexOf("#");
  return hash === -1 ? nodeId : nodeId.slice(0, hash);
}

export function isLoopInnerStep(nodeId: string): boolean {
  return nodeId.includes("#");
}

function time(log: ResumeLog): number {
  const value =
    log.startedAt instanceof Date
      ? log.startedAt.getTime()
      : new Date(log.startedAt).getTime();
  return Number.isNaN(value) ? 0 : value;
}

/**
 * @param logs      logs de la corrida original
 * @param fromNodeId paso desde el que se quiere reintentar (por defecto, el que falló)
 */
export function buildResumePlan(params: {
  logs: ResumeLog[];
  fromNodeId?: string;
}): ResumePlan {
  const { logs } = params;
  if (logs.length === 0) {
    return {
      ok: false,
      reason:
        "La corrida no tiene pasos registrados: no hay desde dónde reanudar. Ejecutá el flujo completo.",
    };
  }

  const failed =
    logs.find(
      (log) => log.nodeId === params.fromNodeId && log.status === "error"
    ) ??
    logs.find((log) => log.status === "error") ??
    (params.fromNodeId
      ? logs.find((log) => log.nodeId === params.fromNodeId)
      : undefined);

  if (!failed) {
    return {
      ok: false,
      reason:
        "Esta corrida no tiene un paso con error. No hay nada que reintentar desde un paso: si querés repetirla, ejecutala de nuevo.",
    };
  }

  const target = params.fromNodeId ?? failed.nodeId;
  if (target !== failed.nodeId) {
    return {
      ok: false,
      reason: `El paso indicado no falló en esta corrida (falló "${failed.nodeName}").`,
    };
  }

  const failedAt = time(failed);
  const topNodeId = topLevelNodeId(failed.nodeId);
  const repeatsLoopItems = isLoopInnerStep(failed.nodeId);

  // Sólo se reutilizan salidas de pasos de primer nivel que terminaron bien
  // ANTES de la falla. Los pasos internos de un Loop no se reutilizan: si el
  // Loop se repite, se repite entero.
  const priorOutputs = salidasAnteriores(logs, topNodeId, failedAt);

  const processedLoopItems = repeatsLoopItems
    ? countProcessedLoopItems(logs, topNodeId)
    : undefined;

  return {
    ok: true,
    fromNodeId: topNodeId,
    failedLogNodeId: failed.nodeId,
    priorOutputs,
    repeatsLoopItems,
    ...(processedLoopItems === undefined ? {} : { processedLoopItems }),
  };
}

/** Salidas de los pasos de primer nivel que terminaron bien antes de la falla. */
function salidasAnteriores(
  logs: ResumeLog[],
  topNodeId: string,
  failedAt: number
): Record<string, PriorOutput> {
  const priorOutputs: Record<string, PriorOutput> = {};
  const seen = new Set<string>();
  const ordered = [...logs].sort((a, b) => time(a) - time(b));
  for (const log of ordered) {
    const reutilizable =
      log.status === "success" &&
      !isLoopInnerStep(log.nodeId) &&
      log.nodeId !== topNodeId &&
      !seen.has(log.nodeId) &&
      time(log) <= failedAt;
    if (!reutilizable) {
      continue;
    }
    seen.add(log.nodeId);
    priorOutputs[log.nodeId] = {
      label: log.nodeName,
      data: log.output ?? null,
    };
  }
  return priorOutputs;
}

/** Cuántos ítems del Loop alcanzaron a completarse antes de la falla. */
function countProcessedLoopItems(
  logs: ResumeLog[],
  loopNodeId: string
): number {
  const items = new Set<string>();
  for (const log of logs) {
    if (!log.nodeId.startsWith(`${loopNodeId}#`)) {
      continue;
    }
    const rest = log.nodeId.slice(loopNodeId.length + 1);
    const item = rest.split(".")[0];
    if (log.status === "success" && item) {
      items.add(item);
    }
  }
  return items.size;
}

/** Tipo mínimo de una conexión para recorrer el grafo sin depender del editor. */
type AristaDelGrafo = { source: string; target: string };

/**
 * Los pasos que vuelven a correr si se reanuda desde `desde`: ese nodo y todo
 * lo que sale de él. Sirve para saber si un reintento va a repetir un paso con
 * efecto que ya se intentó.
 */
export function nodosAlcanzablesDesde(
  edges: AristaDelGrafo[],
  desde: string
): Set<string> {
  const alcanzables = new Set<string>([desde]);
  const pendientes = [desde];
  const porOrigen = new Map<string, string[]>();
  for (const edge of edges) {
    const lista = porOrigen.get(edge.source) ?? [];
    lista.push(edge.target);
    porOrigen.set(edge.source, lista);
  }
  while (pendientes.length > 0) {
    const actual = pendientes.shift() as string;
    for (const siguiente of porOrigen.get(actual) ?? []) {
      if (!alcanzables.has(siguiente)) {
        alcanzables.add(siguiente);
        pendientes.push(siguiente);
      }
    }
  }
  return alcanzables;
}
