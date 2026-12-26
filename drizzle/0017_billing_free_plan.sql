INSERT INTO "billing_plans" ("code","name","tagline","monthly_cents","yearly_cents","limits","custom","sort_order") VALUES
  ('gratis','Gratis','Para probar',0,0,'{"maxActiveWorkflows":1,"maxUsers":1,"maxExecutionsPerMonth":100}'::jsonb,false,0)
ON CONFLICT ("code") DO NOTHING;

ALTER TABLE "company_subscriptions" ADD COLUMN IF NOT EXISTS "last_event_at" timestamp;
