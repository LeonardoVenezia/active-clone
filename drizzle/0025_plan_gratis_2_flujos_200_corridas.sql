-- Plan gratis aprobado el 2026-12-27: 2 flujos activos, 1 usuario y 200
-- ejecuciones por mes. La tabla `billing_plans` manda sobre el default de
-- lib/billing/plans.ts, así que una base que ya tiene la fila vieja (1 / 1 / 100)
-- necesita este update para aplicar el número nuevo.
--
-- No cambia nada de lo que ya corre: el tope se mira al arrancar una corrida,
-- activar un flujo o sumar una persona, y ninguna corrida en curso se corta.
UPDATE "billing_plans"
SET "limits" = '{"maxActiveWorkflows":2,"maxUsers":1,"maxExecutionsPerMonth":200}'::jsonb
WHERE "code" = 'gratis';
