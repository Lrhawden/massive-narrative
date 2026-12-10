-- Staff access management.
-- The allowlist now carries each person's role, and an owner manages it from
-- the app instead of anyone editing the table by hand.
--   owner: an admin who can also manage staff access
--   admin: sees and runs every event, creates events
--   staff: only the events they are assigned to (event_staff)

ALTER TABLE public.staff_allowlist
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'staff';

ALTER TABLE public.staff_allowlist DROP CONSTRAINT IF EXISTS staff_allowlist_role_check;
ALTER TABLE public.staff_allowlist
  ADD CONSTRAINT staff_allowlist_role_check CHECK (role IN ('owner', 'admin', 'staff'));

-- Existing admins keep their access: carry profiles.is_admin onto the allowlist.
UPDATE public.staff_allowlist a
   SET role = 'admin'
  FROM auth.users u
  JOIN public.profiles p ON p.id = u.id
 WHERE lower(u.email) = a.email
   AND p.is_admin
   AND a.role = 'staff';

-- The signed-in user's role, or NULL. Read from auth.users rather than the JWT
-- so a role change or removal applies at once, and only a confirmed email counts.
CREATE OR REPLACE FUNCTION public.my_staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.role
    FROM auth.users u
    JOIN public.staff_allowlist a ON a.email = lower(u.email)
   WHERE u.id = auth.uid()
     AND u.email_confirmed_at IS NOT NULL
     AND NOT coalesce(u.is_anonymous, false);
$$;

-- Admin rights now follow the allowlist role. profiles.is_admin is no longer read.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(public.my_staff_role() IN ('owner', 'admin'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(public.my_staff_role() = 'owner', false);
$$;

-- What the access screen needs to decide what to show.
CREATE OR REPLACE FUNCTION public.staff_access_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'role', public.my_staff_role(),
    'owner_exists', EXISTS (SELECT 1 FROM public.staff_allowlist WHERE role = 'owner')
  );
$$;

-- Bootstrap: while nobody is owner, an admin can take the role.
CREATE OR REPLACE FUNCTION public.staff_access_claim_owner()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  LOCK TABLE public.staff_allowlist IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public.staff_allowlist WHERE role = 'owner') THEN
    RAISE EXCEPTION 'There is already an owner.';
  END IF;
  IF public.my_staff_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only an admin can become the owner.';
  END IF;
  UPDATE public.staff_allowlist a
     SET role = 'owner'
    FROM auth.users u
   WHERE u.id = auth.uid() AND a.email = lower(u.email);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_access_list()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can manage staff access.';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'email', a.email,
        'role', a.role,
        'created_at', a.created_at,
        'user_id', u.id,
        'display_name', p.display_name,
        'event_ids', coalesce(
          (SELECT jsonb_agg(es.event_id) FROM public.event_staff es WHERE es.user_id = u.id),
          '[]'::jsonb
        )
      )
      ORDER BY (a.role = 'owner') DESC, (a.role = 'admin') DESC, a.email
    ), '[]'::jsonb)
    FROM public.staff_allowlist a
    LEFT JOIN auth.users u ON lower(u.email) = a.email
    LEFT JOIN public.profiles p ON p.id = u.id
  );
END;
$$;

-- Add a person, or change the role of one already listed.
CREATE OR REPLACE FUNCTION public.staff_access_save(_email text, _role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _clean text := lower(trim(coalesce(_email, '')));
  _current text;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can manage staff access.';
  END IF;
  IF _clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address.';
  END IF;
  IF _role IS NULL OR _role NOT IN ('owner', 'admin', 'staff') THEN
    RAISE EXCEPTION 'Choose a role: owner, admin or staff.';
  END IF;

  LOCK TABLE public.staff_allowlist IN SHARE ROW EXCLUSIVE MODE;
  SELECT role INTO _current FROM public.staff_allowlist WHERE email = _clean;
  IF _current = 'owner' AND _role <> 'owner'
     AND (SELECT count(*) FROM public.staff_allowlist WHERE role = 'owner') <= 1 THEN
    RAISE EXCEPTION 'Keep at least one owner. Make someone else an owner first.';
  END IF;

  INSERT INTO public.staff_allowlist (email, role)
  VALUES (_clean, _role)
  ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role;
END;
$$;

-- Remove a person. Their event assignments go too, so access ends completely.
CREATE OR REPLACE FUNCTION public.staff_access_remove(_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _clean text := lower(trim(coalesce(_email, '')));
  _current text;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can manage staff access.';
  END IF;

  LOCK TABLE public.staff_allowlist IN SHARE ROW EXCLUSIVE MODE;
  SELECT role INTO _current FROM public.staff_allowlist WHERE email = _clean;
  IF _current IS NULL THEN
    RETURN;
  END IF;
  IF _current = 'owner'
     AND (SELECT count(*) FROM public.staff_allowlist WHERE role = 'owner') <= 1 THEN
    RAISE EXCEPTION 'Keep at least one owner. Make someone else an owner first.';
  END IF;

  DELETE FROM public.event_staff es
   USING auth.users u
   WHERE u.id = es.user_id AND lower(u.email) = _clean;
  DELETE FROM public.staff_allowlist WHERE email = _clean;
END;
$$;

-- Give or take away one event for a person. They must have signed up already.
CREATE OR REPLACE FUNCTION public.staff_access_set_event(_email text, _event_id uuid, _granted boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _clean text := lower(trim(coalesce(_email, '')));
  _user uuid;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Only an owner can manage staff access.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff_allowlist WHERE email = _clean) THEN
    RAISE EXCEPTION 'That email is not on the staff list.';
  END IF;
  SELECT u.id INTO _user FROM auth.users u WHERE lower(u.email) = _clean LIMIT 1;
  IF _user IS NULL THEN
    RAISE EXCEPTION 'They need to create their staff account before you can assign events.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = _event_id) THEN
    RAISE EXCEPTION 'Event not found.';
  END IF;

  IF _granted THEN
    INSERT INTO public.event_staff (event_id, user_id, role)
    VALUES (_event_id, _user, 'dm')
    ON CONFLICT (event_id, user_id) DO NOTHING;
  ELSE
    DELETE FROM public.event_staff WHERE event_id = _event_id AND user_id = _user;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.my_staff_role() FROM public, anon;
REVOKE ALL ON FUNCTION public.is_owner() FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_status() FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_claim_owner() FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_list() FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_save(text, text) FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_remove(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.staff_access_set_event(text, uuid, boolean) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.my_staff_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_status() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_claim_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_list() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_save(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_remove(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_set_event(text, uuid, boolean) TO authenticated, service_role;
