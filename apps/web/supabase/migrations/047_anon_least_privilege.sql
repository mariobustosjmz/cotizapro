-- ================================================
-- Migration: 047_anon_least_privilege.sql
-- El rol anon tenía todos los permisos sobre las tablas de public y RLS era la única barrera.
-- Las páginas públicas (vitrina, solicitud, reseñas, invitación) solo usan funciones SECURITY DEFINER.
-- anon conserva SELECT en organizations y profiles porque /api/health lee organizations y su política
-- consulta profiles; RLS sigue sin devolverle filas.
-- Las tablas nuevas ya no se abren a anon: si una lo necesita, su migración debe dar el permiso.
-- ================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

GRANT SELECT ON public.organizations, public.profiles TO anon;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

-- En self-hosted, supabase_admin también abre a anon las tablas que crea. Solo un superusuario
-- (o miembro de ese rol) puede cambiarlo; en otros entornos se omite con un aviso.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin') THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
    ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sin permiso para cambiar los privilegios predeterminados de supabase_admin';
END;
$$;
