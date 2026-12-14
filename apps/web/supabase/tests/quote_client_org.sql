-- Pruebas de la migración 044: una cotización solo puede apuntar a un cliente de su propia empresa.
--   psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/quote_client_org.sql
-- Requiere el seed demo. Todo corre dentro de una transacción que se revierte.
BEGIN;

CREATE TEMP TABLE _results (name TEXT, ok BOOLEAN, detail TEXT);
GRANT ALL ON _results TO authenticated;

CREATE TEMP TABLE _fx AS
SELECT
  (SELECT id FROM auth.users WHERE email = 'direccion@megaglass.demo.cotizapro.mx') AS owner,
  '00000000-0000-0000-00c0-000000000001'::UUID AS org,
  (SELECT id FROM clients WHERE organization_id = '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS own_client,
  (SELECT id FROM clients WHERE organization_id <> '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS foreign_client;
GRANT SELECT ON _fx TO authenticated;

SELECT set_config('request.jwt.claims',
  json_build_object('role', 'authenticated', 'sub', owner)::text, true)
FROM _fx;
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_fx RECORD;
  v_err TEXT := '';
  v_quote UUID;
BEGIN
  SELECT * INTO v_fx FROM _fx;

  BEGIN
    INSERT INTO quotes (organization_id, quote_number, client_id, valid_until, created_by)
    VALUES (v_fx.org, 'COT-TEST-ORG-1', v_fx.foreign_client, current_date + 30, v_fx.owner);
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
  INSERT INTO _results VALUES ('insert with a client of another org is rejected', v_err = 'client_not_in_org', v_err);

  INSERT INTO quotes (organization_id, quote_number, client_id, valid_until, created_by)
  VALUES (v_fx.org, 'COT-TEST-ORG-2', v_fx.own_client, current_date + 30, v_fx.owner)
  RETURNING id INTO v_quote;
  INSERT INTO _results VALUES ('insert with an own client is accepted', v_quote IS NOT NULL, NULL);

  v_err := '';
  BEGIN
    UPDATE quotes SET client_id = v_fx.foreign_client WHERE id = v_quote;
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
  INSERT INTO _results VALUES ('update to a client of another org is rejected', v_err = 'client_not_in_org', v_err);

  UPDATE quotes SET notes = 'sin cambio de cliente' WHERE id = v_quote;
  INSERT INTO _results SELECT 'updates that keep the client still work',
    (SELECT notes = 'sin cambio de cliente' FROM quotes WHERE id = v_quote), NULL;
END $$;

RESET ROLE;
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name, detail FROM _results ORDER BY ok, name;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM _results;
ROLLBACK;
