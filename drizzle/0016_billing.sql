CREATE TABLE IF NOT EXISTS "billing_plans" (
  "code" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "tagline" text NOT NULL DEFAULT '',
  "monthly_cents" integer NOT NULL,
  "yearly_cents" integer NOT NULL,
  "limits" jsonb NOT NULL,
  "custom" boolean NOT NULL DEFAULT false,
  "sort_order" integer NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT true,
  "updated_at" timestamp NOT NULL DEFAULT now()
);

INSERT INTO "billing_plans" ("code","name","tagline","monthly_cents","yearly_cents","limits","custom","sort_order") VALUES
  ('base','Base','Para empezar a automatizar',3900,39000,'{"maxActiveWorkflows":5,"maxUsers":3,"maxExecutionsPerMonth":3000}'::jsonb,false,1),
  ('operacion','Operación','Para una operación que ya corre sola',9900,99000,'{"maxActiveWorkflows":15,"maxUsers":8,"maxExecutionsPerMonth":15000}'::jsonb,false,2),
  ('a-medida','A medida','Acordado con nosotros',24900,249000,'{"maxActiveWorkflows":40,"maxUsers":25,"maxExecutionsPerMonth":50000}'::jsonb,true,3)
ON CONFLICT ("code") DO NOTHING;

CREATE TABLE IF NOT EXISTS "company_subscriptions" (
  "organization_id" text PRIMARY KEY NOT NULL REFERENCES "organization"("id"),
  "plan_code" text NOT NULL,
  "status" text NOT NULL DEFAULT 'active',
  "interval" text NOT NULL DEFAULT 'month',
  "source" text NOT NULL DEFAULT 'manual',
  "paddle_subscription_id" text UNIQUE,
  "paddle_customer_id" text,
  "paddle_price_id" text,
  "current_period_start" timestamp,
  "current_period_end" timestamp,
  "cancel_at_period_end" boolean NOT NULL DEFAULT false,
  "limits_override" jsonb,
  "note" text,
  "updated_by" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "billing_events" (
  "id" text PRIMARY KEY NOT NULL,
  "type" text NOT NULL,
  "organization_id" text,
  "paddle_subscription_id" text,
  "payload" jsonb NOT NULL,
  "received_at" timestamp NOT NULL DEFAULT now(),
  "processed_at" timestamp,
  "error" text
);

CREATE INDEX IF NOT EXISTS "billing_events_organization_idx" ON "billing_events" ("organization_id","received_at");
CREATE INDEX IF NOT EXISTS "company_subscriptions_paddle_customer_idx" ON "company_subscriptions" ("paddle_customer_id");
DO $billing_index$
BEGIN
  IF to_regclass('public.management_workflow_scopes') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS "management_workflow_scopes_organization_idx" ON "management_workflow_scopes" ("organization_id");
  END IF;
END
$billing_index$;
CREATE INDEX IF NOT EXISTS "workflow_executions_started_at_idx" ON "workflow_executions" ("started_at");
