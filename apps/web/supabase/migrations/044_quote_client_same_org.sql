-- ================================================
-- Migration: 044_quote_client_same_org.sql
-- Una cotización solo puede apuntar a un cliente de su propia empresa.
-- La FK quotes.client_id -> clients(id) se valida sin RLS, así que aceptaba clientes de otra empresa;
-- get_public_quote (041, SECURITY DEFINER) mostraba después su nombre en la liga pública.
-- Las rutas de la API ya lo verifican; este trigger es la segunda capa y aplica a todos los roles.
-- Solo valida escrituras nuevas: las filas existentes no se tocan (revisarlas antes con la consulta del final).
-- ================================================

CREATE OR REPLACE FUNCTION public.guard_quote_client_org()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clients WHERE id = NEW.client_id AND organization_id = NEW.organization_id
  ) THEN
    RAISE EXCEPTION 'client_not_in_org' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_quote_client_org() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_quote_client_org ON public.quotes;
CREATE TRIGGER guard_quote_client_org
  BEFORE INSERT OR UPDATE OF client_id, organization_id ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.guard_quote_client_org();

-- Revisión previa en producción (debe devolver 0):
-- SELECT count(*) FROM quotes q JOIN clients c ON c.id = q.client_id WHERE c.organization_id <> q.organization_id;
