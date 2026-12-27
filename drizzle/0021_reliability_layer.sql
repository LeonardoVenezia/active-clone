-- Tablas que hasta hoy se instalaban a mano (misma forma que
-- sql/management-workflow-scopes.sql y lib/console/schema.ts).
--
-- Ya las crea 0019b, que corre antes de 0020 porque esa migración las
-- consulta. Se repiten acá a propósito: drizzle-kit no aplica una migración
-- nueva cuyo orden es anterior a la última aplicada, así que en una base que
-- ya estaba migrada hasta 0020 (producción, o un entorno creado antes de
-- 0019b) esa 0019b se saltea. Con las dos copias, una base vacía las tiene
-- antes de 0020 y una base a medio migrar las recibe acá. Todo es
-- IF NOT EXISTS: donde ya existen, no cambia nada.
CREATE TABLE IF NOT EXISTS management_workflow_scopes (
  workflow_id text PRIMARY KEY,
  organization_id text NOT NULL,
  assigned_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS management_workflow_scopes_organization_idx
  ON management_workflow_scopes (organization_id);
CREATE TABLE IF NOT EXISTS company_variables (
  organization_id text NOT NULL,
  key text NOT NULL,
  secret boolean NOT NULL DEFAULT false,
  ciphertext text NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, key)
);
CREATE TABLE IF NOT EXISTS company_variable_definitions (
  organization_id text NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  secret boolean NOT NULL,
  created_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, key)
);

-- Capa de confiabilidad (fase 1): reintento por paso, detalle de la falla y
-- aviso al dueño. Todo aditivo: ninguna columna existente cambia de tipo ni
-- de valor, y los flujos que ya existen corren exactamente igual.

-- Intentos que necesitó el paso y detalle de la falla (acción, parámetro,
-- respuesta del servicio, texto de negocio y error técnico completo).
ALTER TABLE "workflow_execution_logs" ADD COLUMN IF NOT EXISTS "attempts" integer DEFAULT 1 NOT NULL;
ALTER TABLE "workflow_execution_logs" ADD COLUMN IF NOT EXISTS "failure" jsonb;

-- Cómo arrancó la corrida y, si es un reintento, de qué corrida y desde qué paso.
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "trigger_kind" text;
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "retry_of_execution_id" text;
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "retry_from_node_id" text;

-- Resumen de la falla a nivel corrida y control del aviso por mail.
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "failure" jsonb;
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "notified_at" timestamp;

-- El historial se lee por flujo y por fecha; el aviso busca la última corrida
-- del mismo flujo.
CREATE INDEX IF NOT EXISTS "workflow_executions_workflow_started_idx"
  ON "workflow_executions" ("workflow_id", "started_at" DESC);
CREATE INDEX IF NOT EXISTS "workflow_execution_logs_execution_started_idx"
  ON "workflow_execution_logs" ("execution_id", "started_at");
