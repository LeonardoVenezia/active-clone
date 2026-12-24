-- Claves de agente por proyecto: alcances, vencimiento y quién las emitió.
-- Aditivo y compatible con las claves que ya existen (quedan con alcances
-- vacíos y sin proyecto, y siguen resolviendo el proyecto por membresía).
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "organization_id" text;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "scopes" jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "expires_at" timestamp;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "created_by_user_id" text;
