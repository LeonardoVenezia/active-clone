/**
 * Executable step for the Datos action (prototype, local only).
 * The organization comes ONLY from the executor-injected _dataOrganizationId
 * (resolved on the server from the workflow's organization scope). Nothing in
 * the node config can choose or override it.
 */
import "server-only";

import { getStepMetadata } from "workflow";

import {
  datosAdd,
  datosApplyTogether,
  datosDefineFields,
  datosList,
  datosRead,
  datosSave,
  datosSaveIfAbsent,
  datosUpdateIfMatches,
} from "../datos/core";
import { cambioAregistrar, etiquetaDeWorkflow } from "../datos/historial";
import { anotarCambio, nombreDeWorkflow } from "../datos/historial-server";
import { pgDatosRepo } from "../datos/repo";
import { type StepInput, withStepLogging } from "./step-handler";

export type DatosInput = StepInput & {
  operation?: string;
  collection?: string;
  key?: string;
  value?: unknown;
  limit?: unknown;
  fields?: unknown;
  expected?: unknown;
  operations?: unknown;
  field?: unknown;
  amount?: unknown;
  startAtZero?: unknown;
  min?: unknown;
  max?: unknown;
  _dataOrganizationId?: string;
  _dataCanDefineFields?: boolean;
  /** Id del workflow que corre, inyectado por el ejecutor (nunca por la config del nodo). */
  _workflowId?: string;
};

const NO_ID =
  "No se pudo identificar esta operación, así que no se hizo nada (para evitar repetirla en un reintento).";
/** Stable id of this step call: the SDK gives the same stepId on every retry/replay of it, unique per call. */
function currentStepId(): string | undefined {
  try {
    const id = getStepMetadata().stepId;
    return typeof id === "string" && id.length > 0 ? id : undefined;
  } catch {
    return;
  }
}

/**
 * El historial del registro: quién lo cambió. Cuando lo cambia un workflow, el
 * actor es el workflow, no una persona: el usuario necesita ver eso cuando algo
 * le aparece mal.
 */
async function anotarDeStep(args: {
  input: DatosInput;
  clave: unknown;
  antes: { existia: boolean; valor: unknown };
  despues: unknown;
  collection?: unknown;
}): Promise<void> {
  const org = args.input._dataOrganizationId;
  const collection =
    typeof args.collection === "string"
      ? args.collection
      : args.input.collection;
  if (!(org && collection && typeof args.clave === "string" && args.clave)) {
    return;
  }
  const cambio = cambioAregistrar(
    args.antes.valor,
    args.despues,
    args.antes.existia
  );
  if (!cambio) {
    return;
  }
  const workflowId = args.input._workflowId;
  const etiqueta = etiquetaDeWorkflow(
    await nombreDeWorkflow(workflowId),
    workflowId
  );
  await anotarCambio({
    organizationId: org,
    collection,
    clave: args.clave,
    actor: { id: workflowId ?? null, etiqueta },
    cambio,
  });
}

/** Las operaciones de "aplicar cambios juntos", para poder leer el antes de cada una. */
function operacionesDeTogether(
  valor: unknown
): { collection: string; key: string }[] {
  let lista = valor;
  if (typeof lista === "string") {
    try {
      lista = JSON.parse(lista);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(lista)) {
    return [];
  }
  const ops: { collection: string; key: string }[] = [];
  for (const op of lista) {
    if (!op || typeof op !== "object") {
      continue;
    }
    const { collection, key } = op as { collection?: unknown; key?: unknown };
    if (typeof collection === "string" && typeof key === "string") {
      ops.push({ collection, key });
    }
  }
  return ops;
}

/** Lo que había antes de escribir: para el historial. */
async function leerAntes(
  org: string | undefined,
  collection: string | undefined,
  clave: unknown
): Promise<{ existia: boolean; valor: unknown }> {
  if (!(org && collection)) {
    return { existia: false, valor: null };
  }
  const previo = await datosRead(pgDatosRepo, org, {
    collection,
    key: clave,
  });
  if (!(previo.success && previo.record)) {
    return { existia: false, valor: null };
  }
  return { existia: true, valor: previo.record.value };
}

type Resultado = { success: boolean } & Record<string, unknown>;

/** Las operaciones que escriben: son las que dejan historial. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: una rama por operación que escribe, cada una con su lectura previa y su historial.
async function escribir(
  input: DatosInput,
  org: string | undefined,
  collection: string | undefined,
  stepId?: string
): Promise<Resultado | null> {
  switch (input.operation) {
    case "save": {
      const antes = await leerAntes(org, collection, input.key);
      const r = await datosSave(pgDatosRepo, org, {
        collection,
        key: input.key,
        value: input.value,
      });
      if (r.success) {
        await anotarDeStep({
          input,
          clave: input.key,
          antes,
          despues: r.record.value,
        });
      }
      return r;
    }
    case "saveIfAbsent": {
      if (!stepId) {
        return { success: false, error: NO_ID };
      }
      const antes = await leerAntes(org, collection, input.key);
      const r = await datosSaveIfAbsent(pgDatosRepo, org, {
        collection,
        key: input.key,
        value: input.value,
        operationId: stepId,
      });
      if (r.success && r.creado && r.record) {
        await anotarDeStep({
          input,
          clave: input.key,
          antes,
          despues: r.record.value,
        });
      }
      return r;
    }
    case "updateIfMatches": {
      if (!stepId) {
        return { success: false, error: NO_ID };
      }
      const antes = await leerAntes(org, collection, input.key);
      const r = await datosUpdateIfMatches(pgDatosRepo, org, {
        collection,
        key: input.key,
        expected: input.expected,
        value: input.value,
        operationId: stepId,
      });
      if (r.success && r.actualizado && r.record) {
        await anotarDeStep({
          input,
          clave: input.key,
          antes,
          despues: r.record.value,
        });
      }
      return r;
    }
    case "add": {
      // Fail closed: without a stable operation identity a retry could add twice.
      if (!stepId) {
        return { success: false, error: NO_ID };
      }
      const antes = await leerAntes(org, collection, input.key);
      const r = await datosAdd(pgDatosRepo, org, {
        collection,
        key: input.key,
        field: input.field,
        amount: input.amount,
        startAtZero: input.startAtZero,
        min: input.min,
        max: input.max,
        operationId: stepId,
      });
      if (r.success && r.aplicado && r.record) {
        await anotarDeStep({
          input,
          clave: input.key,
          antes,
          despues: r.record.value,
        });
      }
      return r;
    }
    case "applyTogether": {
      // Fail closed: without a stable operation identity a retry could apply the list twice.
      if (!stepId) {
        return { success: false, error: NO_ID };
      }
      const ops = operacionesDeTogether(input.operations);
      const previos: { existia: boolean; valor: unknown }[] = [];
      for (const op of ops) {
        previos.push(await leerAntes(org, op.collection, op.key));
      }
      const r = await datosApplyTogether(pgDatosRepo, org, {
        operations: input.operations,
        operationId: stepId,
      });
      if (r.success && r.estado === "aplicado" && Array.isArray(r.records)) {
        for (const [i, registro] of r.records.entries()) {
          const op = ops[i];
          const antes = previos[i];
          if (!(op && antes && registro)) {
            continue;
          }
          await anotarDeStep({
            input,
            collection: op.collection,
            clave: op.key,
            antes,
            despues: registro.value,
          });
        }
      }
      return r;
    }
    default:
      return null;
  }
}

async function stepHandler(input: DatosInput, stepId?: string) {
  const org = input._dataOrganizationId;
  const collection = input.collection;
  try {
    const escrito = await escribir(input, org, collection, stepId);
    if (escrito) {
      return escrito;
    }
    switch (input.operation) {
      case "read":
        return await datosRead(pgDatosRepo, org, {
          collection,
          key: input.key,
        });
      case "list":
        return await datosList(pgDatosRepo, org, {
          collection,
          limit: input.limit,
        });
      case "fields":
        // Server-decided by the executor (owner/admin of the organization); never from the node config.
        if (input._dataCanDefineFields !== true) {
          return {
            success: false as const,
            error:
              "Solo el Dueño o un Admin de la empresa puede definir los campos de una colección.",
          };
        }
        return await datosDefineFields(pgDatosRepo, org, {
          collection,
          fields: input.fields,
        });
      default:
        return {
          success: false as const,
          error: "Elegí una operación: guardar, leer, listar o definir campos.",
        };
    }
  } catch {
    // Never surface SQL or parameters (they can include the organization id).
    return {
      success: false as const,
      error: "No pudimos acceder a los datos. Probá de nuevo.",
    };
  }
}

export async function datosStep(input: DatosInput) {
  "use step";

  const stepId = currentStepId();
  return await withStepLogging(input, () => stepHandler(input, stepId));
}
datosStep.maxRetries = 0;
