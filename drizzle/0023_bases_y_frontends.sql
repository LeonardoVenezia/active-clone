-- Bases y frontends como recursos (fase 2). Aditivo: no toca data_records, no
-- toca los workflows y no cambia ninguna fila existente. Sin filas nuevas, un
-- flujo sigue resolviendo su colección por nombre, como hoy.

-- Base de datos: la identidad de una colección de Datos de la empresa. Los
-- registros siguen en data_records (organization_id, collection, key): esta
-- tabla sólo le da a esa colección un id, un nombre visible y un dueño.
CREATE TABLE IF NOT EXISTS "data_bases" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "project_id" text,
  "name" text NOT NULL,
  "collection" text NOT NULL,
  "created_by_user_id" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "data_bases_org_collection_unique"
  ON "data_bases" ("organization_id", "collection");
CREATE INDEX IF NOT EXISTS "data_bases_org_idx" ON "data_bases" ("organization_id");

-- Frontend: una página con identidad propia de la empresa, fuera del workflow.
-- "page" es la especificación json-render (el mismo formato del nodo Frontend).
-- La publicación vive en la misma fila: slug + active.
CREATE TABLE IF NOT EXISTS "frontends" (
  "id" text PRIMARY KEY NOT NULL,
  "organization_id" text NOT NULL,
  "project_id" text,
  "name" text NOT NULL,
  "workflow_id" text,
  "page" jsonb,
  "slug" text,
  "access" text NOT NULL DEFAULT 'miembros',
  "password_hash" text,
  "published_at" timestamp,
  "active" boolean NOT NULL DEFAULT false,
  "created_by_user_id" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "frontends_slug_unique" ON "frontends" ("slug");
CREATE INDEX IF NOT EXISTS "frontends_org_idx" ON "frontends" ("organization_id");

-- Backfill de bases: cada colección que ya tiene registros (o campos definidos)
-- queda como base, con el nombre de hoy como nombre visible. Idempotente: la
-- clave única (empresa, colección) descarta las que ya existen.
WITH colecciones AS (
  SELECT "organization_id", "collection", min("project_id") AS "project_id"
  FROM "data_records"
  WHERE "collection" NOT LIKE '$%'
  GROUP BY "organization_id", "collection"
  UNION
  SELECT "organization_id", "key" AS "collection", min("project_id") AS "project_id"
  FROM "data_records"
  WHERE "collection" = '$schemas'
  GROUP BY "organization_id", "key"
)
INSERT INTO "data_bases" ("id", "organization_id", "project_id", "name", "collection")
SELECT
  substr(md5(c."organization_id" || ':' || c."collection"), 1, 21),
  c."organization_id",
  c."project_id",
  initcap(replace(c."collection", '_', ' ')),
  c."collection"
FROM colecciones c
WHERE c."collection" <> '$schemas'
ON CONFLICT DO NOTHING;
