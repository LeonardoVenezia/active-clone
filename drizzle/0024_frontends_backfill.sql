-- Frontends a partir de lo que ya existe. Aditivo e idempotente: crea una fila
-- en frontends por cada workflow que ya tenía una página guardada en su nodo
-- Frontend, sin publicar (sin slug, active false) y sin tocar el workflow.
--
-- El nodo sigue con su renderSpec: el fallback de siempre resuelve la página
-- por el nodo hasta que alguien elija el frontend en la config. Lo que cambia
-- es que la página aparece en la sección Frontends y se puede publicar desde
-- ahí.

INSERT INTO "frontends" (
  "id",
  "organization_id",
  "project_id",
  "name",
  "workflow_id",
  "page",
  "access",
  "active",
  "created_by_user_id"
)
SELECT
  substr(md5(w."id"), 1, 21),
  s."organization_id",
  w."project_id",
  w."name",
  w."id",
  (nodo.elem -> 'data' -> 'config' ->> 'renderSpec')::jsonb,
  'miembros',
  false,
  w."user_id"
FROM "workflows" w
JOIN "management_workflow_scopes" s ON s."workflow_id" = w."id"
JOIN LATERAL (
  SELECT elem
  FROM jsonb_array_elements(w."nodes") AS elem
  WHERE elem -> 'data' -> 'config' ->> 'actionType' = 'Frontend'
    AND elem -> 'data' -> 'config' ->> 'renderSpec' IS NOT NULL
    AND length(elem -> 'data' -> 'config' ->> 'renderSpec') BETWEEN 2 AND 200000
  LIMIT 1
) AS nodo ON true
WHERE NOT EXISTS (
  SELECT 1 FROM "frontends" f WHERE f."workflow_id" = w."id"
)
AND (nodo.elem -> 'data' -> 'config' ->> 'renderSpec')::jsonb IS NOT NULL;
