-- Proyecto como unidad visible: workflows, datos y frontend cuelgan de un
-- proyecto. La empresa queda como grupo de personas. Aditivo: cada empresa
-- existente recibe un proyecto por defecto con lo que ya tenía.

CREATE TABLE IF NOT EXISTS "projects" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "name" text NOT NULL,
  "created_by_user_id" text,
  "is_default" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "projects_organization_idx" ON "projects" ("organization_id");

CREATE TABLE IF NOT EXISTS "project_access" (
  "project_id" text NOT NULL,
  "user_id" text NOT NULL,
  "granted_by_user_id" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "project_access_pk" PRIMARY KEY ("project_id", "user_id")
);
CREATE INDEX IF NOT EXISTS "project_access_user_idx" ON "project_access" ("user_id");

ALTER TABLE "workflows" ADD COLUMN IF NOT EXISTS "project_id" text;
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "project_id" text;

-- Un proyecto por defecto por empresa existente (id determinístico, 21 chars).
INSERT INTO "projects" ("id", "organization_id", "name", "is_default")
SELECT substr(md5(o."id"), 1, 21), o."id", 'Proyecto de ' || o."name", true
FROM "organization" o
WHERE NOT EXISTS (
  SELECT 1 FROM "projects" p WHERE p."organization_id" = o."id"
);

-- Lo que hoy está asignado a una empresa pasa al proyecto por defecto.
UPDATE "workflows" w
SET "project_id" = p."id"
FROM "management_workflow_scopes" s
JOIN "projects" p ON p."organization_id" = s."organization_id" AND p."is_default"
WHERE s."workflow_id" = w."id" AND w."project_id" IS NULL;

-- Quien ya es miembro de la empresa conserva el acceso a ese proyecto.
INSERT INTO "project_access" ("project_id", "user_id", "granted_by_user_id")
SELECT p."id", m."user_id", m."user_id"
FROM "projects" p
JOIN "member" m ON m."organization_id" = p."organization_id"
WHERE p."is_default"
  AND NOT EXISTS (
    SELECT 1 FROM "project_access" a
    WHERE a."project_id" = p."id" AND a."user_id" = m."user_id"
  );

-- Datos: la columna nueva guarda el proyecto y la vieja queda como está.
-- Pasar la lectura y la escritura a project_id (con caída a organization_id)
-- necesita cambiar la clave primaria de la tabla, así que va en su propia
-- migración cuando el motor sepa el proyecto de cada corrida.
ALTER TABLE "data_records" ADD COLUMN IF NOT EXISTS "project_id" text;

UPDATE "data_records" d
SET "project_id" = p."id"
FROM "projects" p
WHERE p."organization_id" = d."organization_id"
  AND p."is_default"
  AND d."project_id" IS NULL;
