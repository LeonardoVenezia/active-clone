import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { BuildJobPhase, BuildJobStatus } from "@/lib/agent/build-job-view";
import { db } from "@/lib/db";
import type { FlowEdge, FlowNode } from "@/lib/flow-validator";

/**
 * Estado del armado en segundo plano.
 *
 * La tabla se crea sola la primera vez que se usa, con el mismo patrón que
 * `workflow_chat_messages` (lib/workflow-chat.ts): el armado en segundo plano
 * tiene que poder probarse en un preview sin correr migraciones sobre la base
 * de producción.
 */

export type BuildRoundLog = {
  round: number;
  errorsBefore: number;
  errorsAfter: number;
  changed: boolean;
  reason: string;
};

export type BuildJobState = {
  nodes: FlowNode[];
  edges: FlowEdge[];
  name: string;
  planText: string;
  past: { role: "user" | "assistant"; content: string }[];
  draftMode: boolean;
  startedEmpty: boolean;
  initialIds: string[];
  /** La pasada inicial ya se hizo dentro del request y sólo queda seguir. */
  skipFirstPass: boolean;
  touched: boolean;
  errors: string[];
  rounds: BuildRoundLog[];
  timedOut: boolean;
  /** Una pasada se cortó por su propio tope, no por el techo del trabajo. */
  stepCapped: boolean;
  interrupted: boolean;
  closeReason: string;
  /** La forma del flujo en palabras, antes de llenarlo. */
  outline?: string;
  /** La forma verificada, para llenarla después. */
  skeleton?: unknown;
  /** "direct" cuando la persona ya dio el OK; "ask" cuando hay que pedirlo. */
  approvalMode?: "direct" | "ask";
  /** Trabajo anterior del que viene esta aprobación. */
  approvalFrom?: string;
  /** Colapso determinista de Loops hermanos, si se aplicó. */
  collapsed?: { removed: string[]; into: string; movedSteps: number } | null;
  /** Por qué no se aplicó el colapso (o por qué se descartó). */
  collapseNote?: string;
  connect: unknown | null;
  form: unknown | null;
  usage: { passes: number; modelCalls: number };
};

export type BuildJobResult = {
  validation: string[];
  timedOut: boolean;
  interrupted: boolean;
  closeReason: string;
};

export type BuildJob = {
  id: string;
  workflowId: string;
  userId: string;
  status: BuildJobStatus;
  phase: BuildJobPhase;
  instruction: string;
  state: BuildJobState;
  text: string;
  missing: string[];
  result: BuildJobResult | null;
  cancelRequested: boolean;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
};

export const EMPTY_STATE: BuildJobState = {
  nodes: [],
  edges: [],
  name: "",
  planText: "",
  past: [],
  draftMode: false,
  startedEmpty: true,
  initialIds: [],
  skipFirstPass: false,
  touched: false,
  errors: [],
  rounds: [],
  timedOut: false,
  stepCapped: false,
  interrupted: false,
  closeReason: "no-build",
  connect: null,
  form: null,
  usage: { passes: 0, modelCalls: 0 },
};

let ready: Promise<unknown> | null = null;
function ensure() {
  ready ??= db
    .execute(
      sql`CREATE TABLE IF NOT EXISTS workflow_build_jobs (
        id text PRIMARY KEY,
        workflow_id text NOT NULL,
        user_id text NOT NULL,
        status text NOT NULL,
        phase text NOT NULL,
        instruction text NOT NULL,
        state jsonb NOT NULL,
        text text NOT NULL DEFAULT '',
        missing jsonb,
        result jsonb,
        cancel_requested boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        finished_at timestamptz
      )`
    )
    .then(() =>
      db.execute(
        sql`CREATE INDEX IF NOT EXISTS workflow_build_jobs_idx ON workflow_build_jobs (workflow_id, created_at DESC)`
      )
    )
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

type Row = {
  id: string;
  workflow_id: string;
  user_id: string;
  status: string;
  phase: string;
  instruction: string;
  state: unknown;
  text: string;
  missing: unknown;
  result: unknown;
  cancel_requested: boolean;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

function toJob(row: Row): BuildJob {
  const state = {
    ...EMPTY_STATE,
    ...((row.state ?? {}) as Partial<BuildJobState>),
  };
  return {
    id: String(row.id),
    workflowId: String(row.workflow_id),
    userId: String(row.user_id),
    status: row.status as BuildJobStatus,
    phase: row.phase as BuildJobPhase,
    instruction: String(row.instruction),
    state,
    text: String(row.text ?? ""),
    missing: Array.isArray(row.missing) ? (row.missing as string[]) : [],
    result: (row.result as BuildJobResult | null) ?? null,
    cancelRequested: row.cancel_requested === true,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    finishedAt: row.finished_at
      ? new Date(row.finished_at).toISOString()
      : null,
  };
}

export async function createBuildJob(input: {
  userId: string;
  workflowId: string;
  instruction: string;
  state: BuildJobState;
}): Promise<BuildJob> {
  await ensure();
  const id = randomUUID();
  const rows = await db.execute(sql`INSERT INTO workflow_build_jobs
      (id, workflow_id, user_id, status, phase, instruction, state)
    VALUES (${id}, ${input.workflowId}, ${input.userId}, 'queued', 'queued', ${input.instruction.slice(0, 2000)}, ${JSON.stringify(input.state)}::jsonb)
    RETURNING *`);
  return toJob(rows[0] as Row);
}

export async function getBuildJob(id: string): Promise<BuildJob | null> {
  await ensure();
  const rows = await db.execute(
    sql`SELECT * FROM workflow_build_jobs WHERE id = ${id} LIMIT 1`
  );
  return rows[0] ? toJob(rows[0] as Row) : null;
}

export async function activeBuildJob(
  workflowId: string,
  userId: string
): Promise<BuildJob | null> {
  await ensure();
  const rows = await db.execute(sql`SELECT * FROM workflow_build_jobs
    WHERE workflow_id = ${workflowId} AND user_id = ${userId} AND status IN ('queued','running')
    ORDER BY created_at DESC LIMIT 1`);
  return rows[0] ? toJob(rows[0] as Row) : null;
}

/**
 * El trabajo que espera el OK del usuario. No vence: si vuelve tres horas
 * después y dice "dale", se arma desde el esqueleto guardado.
 */
export async function awaitingApprovalJob(
  workflowId: string,
  userId: string
): Promise<BuildJob | null> {
  await ensure();
  const rows = await db.execute(sql`SELECT * FROM workflow_build_jobs
    WHERE workflow_id = ${workflowId} AND user_id = ${userId}
      AND status = 'awaiting_approval'
      AND coalesce(state->>'approvalResolved','') = ''
    ORDER BY created_at DESC LIMIT 1`);
  const row = rows[0] as Row | undefined;
  return row ? toJob(row) : null;
}

/** Deja el trabajo esperando el OK: ni fallido ni parcial, sin armar solo. */
export async function markAwaitingApproval(
  id: string,
  text: string,
  state: BuildJobState
): Promise<void> {
  await ensure();
  const next = { ...state, approvalAskedAt: new Date().toISOString() };
  await db.execute(sql`UPDATE workflow_build_jobs
    SET status = 'awaiting_approval', phase = 'approval', text = ${text.slice(0, 8000)},
        state = ${JSON.stringify(next)}::jsonb, updated_at = now()
    WHERE id = ${id}`);
}

/** El usuario contestó: la fila deja de esperar (se retoma o gana un pedido nuevo). */
export async function resolveApproval(
  id: string,
  how: "resumed" | "superseded",
  state: BuildJobState
): Promise<void> {
  await ensure();
  const next = { ...state, approvalResolved: how };
  await db.execute(sql`UPDATE workflow_build_jobs
    SET finished_at = now(), state = ${JSON.stringify(next)}::jsonb, updated_at = now()
    WHERE id = ${id} AND status = 'awaiting_approval'`);
}

export async function latestBuildJob(
  workflowId: string,
  userId: string
): Promise<BuildJob | null> {
  await ensure();
  const rows = await db.execute(sql`SELECT * FROM workflow_build_jobs
    WHERE workflow_id = ${workflowId} AND user_id = ${userId}
      AND created_at > now() - interval '2 hours'
    ORDER BY created_at DESC LIMIT 1`);
  return rows[0] ? toJob(rows[0] as Row) : null;
}

export async function saveBuildState(
  id: string,
  state: BuildJobState
): Promise<void> {
  await ensure();
  await db.execute(
    sql`UPDATE workflow_build_jobs SET state = ${JSON.stringify(state)}::jsonb, updated_at = now() WHERE id = ${id}`
  );
}

export async function saveBuildText(id: string, text: string): Promise<void> {
  await ensure();
  await db.execute(
    sql`UPDATE workflow_build_jobs SET text = ${text.slice(0, 8000)}, updated_at = now() WHERE id = ${id}`
  );
}

export async function setBuildPhase(
  id: string,
  status: BuildJobStatus,
  phase: BuildJobPhase
): Promise<void> {
  await ensure();
  await db.execute(
    sql`UPDATE workflow_build_jobs SET status = ${status}, phase = ${phase}, updated_at = now() WHERE id = ${id}`
  );
}

export async function finishBuildJob(
  id: string,
  input: { status: BuildJobStatus; missing: string[]; result: BuildJobResult }
): Promise<void> {
  await ensure();
  await db.execute(sql`UPDATE workflow_build_jobs
    SET status = ${input.status}, phase = 'finished', missing = ${JSON.stringify(input.missing)}::jsonb,
        result = ${JSON.stringify(input.result)}::jsonb, finished_at = now(), updated_at = now()
    WHERE id = ${id}`);
}

export async function requestBuildCancel(
  id: string,
  userId: string
): Promise<boolean> {
  await ensure();
  const rows =
    await db.execute(sql`UPDATE workflow_build_jobs SET cancel_requested = true, updated_at = now()
    WHERE id = ${id} AND user_id = ${userId} AND status IN ('queued','running') RETURNING id`);
  return rows.length > 0;
}

export async function isBuildCancelRequested(id: string): Promise<boolean> {
  await ensure();
  const rows = await db.execute(
    sql`SELECT cancel_requested FROM workflow_build_jobs WHERE id = ${id} LIMIT 1`
  );
  return rows[0]
    ? (rows[0] as { cancel_requested: boolean }).cancel_requested === true
    : true;
}

/** Cierra trabajos que quedaron colgados (proceso caído, tope duro pasado). */
export async function sweepStaleBuildJobs(
  workflowId: string,
  userId: string
): Promise<void> {
  await ensure();
  await db.execute(sql`UPDATE workflow_build_jobs
    SET status = 'failed', phase = 'finished', finished_at = now(), updated_at = now(),
        missing = ${JSON.stringify(["el armado se cortó y no pude terminarlo"])}::jsonb
    WHERE workflow_id = ${workflowId} AND user_id = ${userId} AND status IN ('queued','running')
      AND created_at < now() - interval '20 minutes'`);
  // La espera del OK se cierra a los 30 minutos, como "esperando tu OK": ni
  // fallida ni parcial. La propuesta NO vence: el esqueleto guardado sigue ahí.
  await db.execute(sql`UPDATE workflow_build_jobs
    SET finished_at = now(), updated_at = now()
    WHERE workflow_id = ${workflowId} AND user_id = ${userId} AND status = 'awaiting_approval'
      AND finished_at IS NULL
      AND updated_at < now() - interval '30 minutes'`);
}
