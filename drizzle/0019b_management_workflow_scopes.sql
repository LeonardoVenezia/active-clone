-- Tablas que hasta hoy se instalaban a mano con los scripts de sql/.
--
-- La migración 0020 (proyectos y accesos) hace un UPDATE sobre
-- management_workflow_scopes, así que sin esta tabla el conjunto de
-- migraciones no corre sobre una base vacía: se podía reproducir producción
-- pero no crear un entorno nuevo (pruebas, otra máquina, staging).
--
-- Va con un nombre anterior a 0020 a propósito: tiene que existir cuando 0020
-- la consulta. Es idempotente (IF NOT EXISTS), así que en una base donde ya
-- se instaló a mano —producción incluida— no cambia nada ni pisa datos.
--
-- La forma es la real: la misma de sql/management-workflow-scopes.sql,
-- sql/company-variable-definitions.sql y lib/console/schema.ts, que es lo que
-- usa el código hoy.
--
-- Fuera de alcance a propósito: las tablas del panel de clientes
-- (console_grants, console_sessions, console_audit, console_memberships,
-- console_workflow_settings, console_change_requests, console_preferences).
-- Siguen instalándose explícitas con sql/console-runtime.sql en un entorno
-- aislado, como dice el comentario de lib/console/schema.ts.

CREATE TABLE IF NOT EXISTS management_workflow_scopes (
  workflow_id text PRIMARY KEY,
  organization_id text NOT NULL,
  assigned_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS management_workflow_scopes_organization_idx
  ON management_workflow_scopes (organization_id);

-- Valores de variables por empresa (cifrados). El motor los lee en cada
-- corrida que usa referencias de empresa.
CREATE TABLE IF NOT EXISTS company_variables (
  organization_id text NOT NULL,
  key text NOT NULL,
  secret boolean NOT NULL DEFAULT false,
  ciphertext text NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, key)
);

-- Declaración de las variables: qué campos ve cada empresa y cuáles son
-- secretos.
CREATE TABLE IF NOT EXISTS company_variable_definitions (
  organization_id text NOT NULL,
  key text NOT NULL,
  label text NOT NULL,
  secret boolean NOT NULL,
  created_by text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, key)
);
