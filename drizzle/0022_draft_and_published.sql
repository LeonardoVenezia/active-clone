-- Borrador contra publicado (fase 2). Aditivo: no cambia tipos ni valores
-- existentes, y un flujo sin versión publicada sigue corriendo su borrador
-- exactamente como hoy.

-- Versiones publicadas. Cada publicación guarda una foto completa del grafo.
CREATE TABLE IF NOT EXISTS "workflow_versions" (
  "id" text PRIMARY KEY NOT NULL,
  "workflow_id" text NOT NULL REFERENCES "workflows"("id"),
  "version" integer NOT NULL,
  "nodes" jsonb NOT NULL,
  "edges" jsonb NOT NULL,
  "note" text,
  "published_by_user_id" text,
  "published_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "workflow_versions_workflow_version_unique"
  ON "workflow_versions" ("workflow_id", "version");

-- Cuál está publicada. Null = nunca se publicó: se ejecuta el borrador.
ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "published_version_id" text;
ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "published_at" timestamp;

-- Qué versión corrió cada ejecución, para poder leer el historial sin dudas.
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "workflow_version_id" text;
ALTER TABLE "workflow_executions" ADD COLUMN IF NOT EXISTS "workflow_version" integer;
