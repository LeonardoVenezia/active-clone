-- Borrar una empresa con suscripción fallaba por la FK de company_subscriptions.
-- La pasamos a ON DELETE CASCADE y limpiamos la empresa de prueba que quedó a medias.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'company_subscriptions'::regclass
      AND contype = 'f'
      AND confrelid = 'organization'::regclass
  LOOP
    EXECUTE format('ALTER TABLE "company_subscriptions" DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE "company_subscriptions"
  ADD CONSTRAINT "company_subscriptions_organization_id_fk"
  FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;

DO $$
BEGIN
  DELETE FROM "organization" WHERE "id" = 'BcKckj7B6t522UEpSzcNFrExsXlw1V6D';
EXCEPTION WHEN others THEN
  RAISE NOTICE 'No se pudo borrar la empresa de prueba: %', SQLERRM;
END $$;
