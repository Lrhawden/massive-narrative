-- 1. Pin search_path on the only function missing it.
CREATE OR REPLACE FUNCTION public.seal_player_score()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.visibility = 'player' THEN
    NEW.sealed := true;
  END IF;
  RETURN NEW;
END;
$function$;

-- 2. Attachments must follow the same visibility rules as their dispatch.
DROP POLICY IF EXISTS "Players read attachments on visible dispatches" ON public.post_media;
CREATE POLICY "Players read attachments on visible dispatches"
ON public.post_media
FOR SELECT
TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.posts p
  WHERE p.id = post_media.post_id
    AND (
      public.is_event_staff(p.event_id)
      OR (
        p.event_id = public.my_player_event_id()
        AND p.status = 'sent'
        AND p.deleted_at IS NULL
        AND (p.visible_from IS NULL OR p.visible_from <= now())
        AND (
          p.target_type = 'all'
          OR (p.target_type = 'faction' AND p.target_faction_id = public.my_faction_id())
          OR (p.target_type = 'player' AND p.target_player_id = public.my_player_id())
        )
      )
    )
));

-- 3. Nobody may self-grant admin.
ALTER TABLE public.profiles ALTER COLUMN is_admin SET DEFAULT false;

DROP POLICY IF EXISTS "own profile insert" ON public.profiles;
CREATE POLICY "own profile insert"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (id = auth.uid() AND is_admin = false);

DROP POLICY IF EXISTS "own profile update" ON public.profiles;
CREATE POLICY "own profile update"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (
  id = auth.uid()
  AND is_admin = (SELECT p.is_admin FROM public.profiles p WHERE p.id = auth.uid())
);

-- 4. Campaign media reads limited to staff of that event or players in it.
DROP POLICY IF EXISTS "Signed-in users read campaign media" ON storage.objects;
CREATE POLICY "Event staff and players read campaign media"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'campaign-media'
  AND (
    public.is_admin()
    OR public.is_event_staff(((storage.foldername(name))[1])::uuid)
    OR ((storage.foldername(name))[1])::uuid = public.my_player_event_id()
  )
);

-- 5. Revoke EXECUTE on privileged functions from anonymous callers,
--    keeping only the public display/gallery/staff-allowlist entry points.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname NOT IN ('display_feed','gallery_feed','display_trackers','is_staff_email_allowed')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', r.sig);
  END LOOP;
END $$;

-- 6. Internal-only helpers are not callable by signed-in users either.
REVOKE ALL ON FUNCTION public.apply_score_caps(uuid, uuid, uuid, integer, integer, text, text, boolean, boolean, boolean, uuid) FROM authenticated;
REVOKE ALL ON FUNCTION public.score_headroom_calc(uuid, uuid, uuid, integer) FROM authenticated;
REVOKE ALL ON FUNCTION public.generate_login_code() FROM authenticated;
REVOKE ALL ON FUNCTION public.tracker_award(public.trackers, uuid, integer, text) FROM authenticated;