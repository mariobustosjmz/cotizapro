-- Pruebas de la migración 045: eventos de agenda y recordatorios solo apuntan a datos de su propia empresa.
--   psql "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/org_refs_same_org.sql
-- Requiere el seed demo. Todo corre dentro de una transacción que se revierte.
BEGIN;

CREATE TEMP TABLE _results (name TEXT, ok BOOLEAN, detail TEXT);
GRANT ALL ON _results TO authenticated;

CREATE TEMP TABLE _fx AS
SELECT
  (SELECT id FROM auth.users WHERE email = 'direccion@megaglass.demo.cotizapro.mx') AS owner,
  '00000000-0000-0000-00c0-000000000001'::UUID AS org,
  (SELECT id FROM clients WHERE organization_id = '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS own_client,
  (SELECT id FROM clients WHERE organization_id <> '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS foreign_client,
  (SELECT id FROM quotes WHERE organization_id = '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS own_quote,
  (SELECT id FROM quotes WHERE organization_id <> '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS foreign_quote,
  (SELECT id FROM profiles WHERE organization_id <> '00000000-0000-0000-00c0-000000000001' ORDER BY created_at LIMIT 1) AS foreign_user;
GRANT SELECT ON _fx TO authenticated;

SELECT set_config('request.jwt.claims',
  json_build_object('role', 'authenticated', 'sub', owner)::text, true)
FROM _fx;
SET LOCAL ROLE authenticated;

CREATE FUNCTION pg_temp.try_event(p_org UUID, p_client UUID, p_quote UUID, p_user UUID) RETURNS TEXT
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO work_events (organization_id, client_id, quote_id, assigned_to, title, event_type, scheduled_start, scheduled_end)
  VALUES (p_org, p_client, p_quote, p_user, 'TEST-ORG-REFS', 'medicion', now() + interval '1 day', now() + interval '1 day 1 hour');
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;

CREATE FUNCTION pg_temp.try_reminder(p_org UUID, p_owner UUID, p_client UUID, p_quote UUID) RETURNS TEXT
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO follow_up_reminders (organization_id, client_id, related_quote_id, title, reminder_type, scheduled_date, created_by)
  VALUES (p_org, p_client, p_quote, 'TEST-ORG-REFS', 'follow_up', current_date + 3, p_owner);
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN SQLERRM;
END $$;

DO $$
DECLARE
  v_fx RECORD;
  v_res TEXT;
  v_event UUID;
BEGIN
  SELECT * INTO v_fx FROM _fx;

  v_res := pg_temp.try_event(v_fx.org, v_fx.foreign_client, NULL, NULL);
  INSERT INTO _results VALUES ('event with a client of another org is rejected', v_res = 'client_not_in_org', v_res);
  v_res := pg_temp.try_event(v_fx.org, v_fx.own_client, v_fx.foreign_quote, NULL);
  INSERT INTO _results VALUES ('event with a quote of another org is rejected', v_res = 'quote_not_in_org', v_res);
  v_res := pg_temp.try_event(v_fx.org, v_fx.own_client, NULL, v_fx.foreign_user);
  INSERT INTO _results VALUES ('event assigned to a user of another org is rejected', v_res = 'assignee_not_in_org', v_res);
  v_res := pg_temp.try_event(v_fx.org, v_fx.own_client, v_fx.own_quote, v_fx.owner);
  INSERT INTO _results VALUES ('event with own client, quote and user is accepted', v_res = 'ok', v_res);

  SELECT id INTO v_event FROM work_events WHERE title = 'TEST-ORG-REFS' LIMIT 1;
  BEGIN
    UPDATE work_events SET quote_id = v_fx.foreign_quote WHERE id = v_event;
    v_res := 'ok';
  EXCEPTION WHEN OTHERS THEN v_res := SQLERRM; END;
  INSERT INTO _results VALUES ('event update to a quote of another org is rejected', v_res = 'quote_not_in_org', v_res);

  UPDATE work_events SET notes = 'sin cambio de referencias' WHERE id = v_event;
  INSERT INTO _results SELECT 'event updates that keep references still work',
    (SELECT notes = 'sin cambio de referencias' FROM work_events WHERE id = v_event), NULL;

  v_res := pg_temp.try_reminder(v_fx.org, v_fx.owner, v_fx.foreign_client, NULL);
  INSERT INTO _results VALUES ('reminder with a client of another org is rejected', v_res = 'client_not_in_org', v_res);
  v_res := pg_temp.try_reminder(v_fx.org, v_fx.owner, v_fx.own_client, v_fx.foreign_quote);
  INSERT INTO _results VALUES ('reminder with a quote of another org is rejected', v_res = 'quote_not_in_org', v_res);
  v_res := pg_temp.try_reminder(v_fx.org, v_fx.owner, v_fx.own_client, v_fx.own_quote);
  INSERT INTO _results VALUES ('reminder with own client and quote is accepted', v_res = 'ok', v_res);
END $$;

RESET ROLE;
SELECT CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, name, detail FROM _results ORDER BY ok, name;
SELECT count(*) FILTER (WHERE ok) AS passed, count(*) FILTER (WHERE NOT ok) AS failed FROM _results;
ROLLBACK;
