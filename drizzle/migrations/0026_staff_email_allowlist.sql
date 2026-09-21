CREATE TABLE IF NOT EXISTS public.staff_allowlist (
  email text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.staff_allowlist TO authenticated;
GRANT ALL ON public.staff_allowlist TO service_role;

ALTER TABLE public.staff_allowlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allowlisted staff can read their own entry" ON public.staff_allowlist;
CREATE POLICY "Allowlisted staff can read their own entry"
ON public.staff_allowlist
FOR SELECT
TO authenticated
USING (email = lower(coalesce((auth.jwt() ->> 'email'), '')));

CREATE OR REPLACE FUNCTION public.is_staff_email_allowed(_email text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff_allowlist
    WHERE email = lower(trim(coalesce(_email, '')))
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_is_allowed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) THEN true
    ELSE public.is_staff_email_allowed(auth.jwt() ->> 'email')
  END;
$$;

REVOKE ALL ON FUNCTION public.is_staff_email_allowed(text) FROM public;
GRANT EXECUTE ON FUNCTION public.is_staff_email_allowed(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_is_allowed() TO anon, authenticated, service_role;
