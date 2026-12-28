-- Historial de cambios por registro (aditivo). No toca data_records, no toca
-- data_bases y no cambia ninguna fila existente: sin filas nuevas, un registro
-- simplemente no tiene historial y la pantalla no muestra nada.
--
-- Qué cambió, campo por campo, con quién y cuándo. No es un sistema de
-- auditoría: se guarda el antes y el después de lo que cambió, no el registro
-- entero en cada versión.
CREATE TABLE IF NOT EXISTS "data_record_changes" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "collection" text NOT NULL,
  "record_key" text NOT NULL,
  "action" text NOT NULL,
  "actor_user_id" text,
  "actor_label" text NOT NULL,
  "changes" jsonb NOT NULL,
  "changed_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "data_record_changes_record_idx"
  ON "data_record_changes" ("organization_id", "collection", "record_key", "changed_at");
