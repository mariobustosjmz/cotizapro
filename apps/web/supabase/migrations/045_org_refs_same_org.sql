-- ================================================
-- Migration: 045_org_refs_same_org.sql
-- Eventos de agenda y recordatorios solo pueden apuntar a clientes, cotizaciones y usuarios de su propia empresa.
-- Las llaves foráneas se validan sin RLS, así que aceptaban referencias de otra empresa (mismo caso que 044).
-- Las rutas de la API ya lo verifican; estos triggers son la segunda capa y aplican a todos los roles.
-- Solo validan escrituras nuevas: revisar antes las filas existentes con las consultas del final.
-- ================================================

CREATE OR REPLACE FUNCTION public.guard_work_event_refs()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = NEW.client_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'client_not_in_org' USING ERRCODE = '23503';
  END IF;
  IF NEW.quote_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.quotes WHERE id = NEW.quote_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'quote_not_in_org' USING ERRCODE = '23503';
  END IF;
  IF NEW.assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.assigned_to AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'assignee_not_in_org' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_reminder_refs()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = NEW.client_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'client_not_in_org' USING ERRCODE = '23503';
  END IF;
  IF NEW.related_quote_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.quotes WHERE id = NEW.related_quote_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'quote_not_in_org' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_work_event_refs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_reminder_refs() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_work_event_refs ON public.work_events;
CREATE TRIGGER guard_work_event_refs
  BEFORE INSERT OR UPDATE OF client_id, quote_id, assigned_to, organization_id ON public.work_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_work_event_refs();

DROP TRIGGER IF EXISTS guard_reminder_refs ON public.follow_up_reminders;
CREATE TRIGGER guard_reminder_refs
  BEFORE INSERT OR UPDATE OF client_id, related_quote_id, organization_id ON public.follow_up_reminders
  FOR EACH ROW EXECUTE FUNCTION public.guard_reminder_refs();

-- Revisión previa en producción (todas deben devolver 0):
-- SELECT count(*) FROM work_events w JOIN clients c ON c.id = w.client_id WHERE c.organization_id <> w.organization_id;
-- SELECT count(*) FROM work_events w JOIN quotes q ON q.id = w.quote_id WHERE q.organization_id <> w.organization_id;
-- SELECT count(*) FROM work_events w JOIN profiles p ON p.id = w.assigned_to WHERE p.organization_id IS DISTINCT FROM w.organization_id;
-- SELECT count(*) FROM follow_up_reminders r JOIN clients c ON c.id = r.client_id WHERE c.organization_id <> r.organization_id;
-- SELECT count(*) FROM follow_up_reminders r JOIN quotes q ON q.id = r.related_quote_id WHERE q.organization_id <> r.organization_id;
