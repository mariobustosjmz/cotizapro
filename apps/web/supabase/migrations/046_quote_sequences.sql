-- ================================================
-- Migration: 046_quote_sequences.sql
-- Folios de cotización con contador por empresa y año: nunca se reusa un número (puede haber huecos).
-- Antes: COUNT(*) + 1 chocaba con UNIQUE(organization_id, quote_number) al borrar una cotización,
-- y LPAD(n, 3) recortaba los folios de 4 cifras.
-- El primer folio del año continúa después del más alto existente; si un número ya está tomado
-- (p. ej. por un insert explícito del seed), se salta.
-- ================================================

CREATE TABLE IF NOT EXISTS public.quote_sequences (
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  last_number INTEGER NOT NULL CHECK (last_number >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, year)
);

ALTER TABLE public.quote_sequences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quote_sequences FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_quote_number(org_id UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM now())::INTEGER;
  v_prefix TEXT := 'COT-' || EXTRACT(YEAR FROM now())::TEXT || '-';
  v_next INTEGER;
  v_number TEXT;
BEGIN
  -- service_role (sin auth.uid) puede generar para cualquier empresa; un usuario solo para la suya.
  IF auth.uid() IS NOT NULL AND org_id IS DISTINCT FROM public.user_organization_id() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE quote_sequences SET last_number = last_number + 1, updated_at = now()
  WHERE organization_id = org_id AND year = v_year
  RETURNING last_number INTO v_next;

  IF v_next IS NULL THEN
    INSERT INTO quote_sequences AS s (organization_id, year, last_number)
    VALUES (org_id, v_year, 1 + (
      SELECT coalesce(max(substring(quote_number FROM length(v_prefix) + 1)::INTEGER), 0)
      FROM quotes
      WHERE organization_id = org_id AND quote_number ~ ('^' || v_prefix || '[0-9]+$')
    ))
    ON CONFLICT (organization_id, year) DO UPDATE SET last_number = s.last_number + 1, updated_at = now()
    RETURNING last_number INTO v_next;
  END IF;

  LOOP
    v_number := v_prefix || lpad(v_next::TEXT, greatest(3, length(v_next::TEXT)), '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM quotes WHERE organization_id = org_id AND quote_number = v_number);
    UPDATE quote_sequences SET last_number = last_number + 1, updated_at = now()
    WHERE organization_id = org_id AND year = v_year
    RETURNING last_number INTO v_next;
  END LOOP;

  RETURN v_number;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.generate_quote_number(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_quote_number(UUID) TO authenticated, service_role;

COMMENT ON FUNCTION public.generate_quote_number IS 'Folio COT-YYYY-### por empresa y año; nunca reusa números (046)';
