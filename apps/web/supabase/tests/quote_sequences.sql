-- Pruebas de la migración 046: folios de cotización por empresa y año, sin reusar números.
--   psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/quote_sequences.sql
-- Requiere el seed demo. Todo corre dentro de una transacción que se revierte.
BEGIN;

CREATE TEMP TABLE _results (name TEXT, ok BOOLEAN, detail TEXT);
GRANT ALL ON _results TO authenticated;

CREATE TEMP TABLE _fx AS
SELECT
  (SELECT id FROM auth.users WHERE email = 'direccion@megaglass.demo.cotizapro.mx') AS owner,
  '00000000-0000-0000-00c0-000000000001'::UUID AS org,
  '00000000-0000-0000-00c0-000000000002'::UUID AS other_org,
  (SELECT id FROM clients WHERE organization_id = '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS client,
  'COT-' || EXTRACT(YEAR FROM now())::TEXT || '-' AS prefix;
GRANT SELECT ON _fx TO authenticated;

SELECT set_config('request.jwt.claims',
  json_build_object('role', 'authenticated', 'sub', owner)::text, true)
FROM _fx;
SET LOCAL ROLE authenticated;

CREATE FUNCTION pg_temp.new_quote(p_number TEXT) RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE v_fx RECORD; v_id UUID;
BEGIN
  SELECT * INTO v_fx FROM _fx;
  INSERT INTO quotes (organization_id, quote_number, client_id, valid_until, created_by)
  VALUES (v_fx.org, p_number, v_fx.client, current_date + 30, v_fx.owner) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION pg_temp.seq_of(p_number TEXT) RETURNS INTEGER LANGUAGE sql AS $$
  SELECT split_part(p_number, '-', 3)::INTEGER
$$;

DO $$
DECLARE
  v_fx RECORD;
  v_max INTEGER;
  n1 TEXT; n2 TEXT; n3 TEXT; n4 TEXT; n5 TEXT;
  v_first UUID;
  v_err TEXT := '';
BEGIN
  SELECT * INTO v_fx FROM _fx;
  SELECT max(pg_temp.seq_of(quote_number)) INTO v_max FROM quotes
  WHERE organization_id = v_fx.org AND quote_number LIKE v_fx.prefix || '%';

  n1 := generate_quote_number(v_fx.org);
  INSERT INTO _results VALUES ('first number continues after the highest existing one', pg_temp.seq_of(n1) = coalesce(v_max, 0) + 1, n1);
  v_first := pg_temp.new_quote(n1);

  n2 := generate_quote_number(v_fx.org);
  PERFORM pg_temp.new_quote(n2);
  DELETE FROM quotes WHERE id = v_first;
  n3 := generate_quote_number(v_fx.org);
  INSERT INTO _results VALUES ('after deleting a quote the next number does not collide',
    NOT EXISTS (SELECT 1 FROM quotes WHERE organization_id = v_fx.org AND quote_number = n3), n3);
  INSERT INTO _results VALUES ('a deleted number is never reused', pg_temp.seq_of(n3) > pg_temp.seq_of(n2), n2 || ' -> ' || n3);

  PERFORM pg_temp.new_quote(v_fx.prefix || lpad((pg_temp.seq_of(n3) + 1)::TEXT, 3, '0'));
  n4 := generate_quote_number(v_fx.org);
  INSERT INTO _results VALUES ('skips a number already taken by an explicit insert',
    NOT EXISTS (SELECT 1 FROM quotes WHERE organization_id = v_fx.org AND quote_number = n4), n4);

  BEGIN
    PERFORM generate_quote_number(v_fx.other_org);
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM; END;
  INSERT INTO _results VALUES ('cannot draw numbers for another org', v_err = 'forbidden', v_err);
END $$;

RESET ROLE;
UPDATE quote_sequences SET last_number = 999
WHERE organization_id = (SELECT org FROM _fx) AND year = EXTRACT(YEAR FROM now())::INTEGER;
SET LOCAL ROLE authenticated;
DO $$
DECLARE v_fx RECORD; n5 TEXT;
BEGIN
  SELECT * INTO v_fx FROM _fx;
  n5 := generate_quote_number(v_fx.org);
  INSERT INTO _results VALUES ('numbers past 999 keep all digits', n5 = v_fx.prefix || '1000', n5);
END $$;

RESET ROLE;
INSERT INTO _results SELECT 'sequence table is not readable by clients',
  NOT has_table_privilege('authenticated', 'quote_sequences', 'SELECT'), NULL;
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name, detail FROM _results ORDER BY ok, name;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM _results;
ROLLBACK;
