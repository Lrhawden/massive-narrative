-- Restart an event: fresh copy of every library plus the player roster (new codes).
CREATE OR REPLACE FUNCTION public.restart_event(_source_id uuid, _name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _new_id uuid;
  _uid uuid := auth.uid();
  _row record;
  _media_id uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;
  IF NOT public.is_event_staff(_source_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF COALESCE(btrim(_name), '') = '' THEN
    RAISE EXCEPTION 'Name the new event';
  END IF;

  _new_id := public.clone_event(_source_id, _name, jsonb_build_object(
    'factions', true, 'systems', true, 'definitions', true, 'senders', true,
    'media', true, 'objectives', true, 'posts', true, 'trackers', true,
    'rules', true, 'victory', true));

  FOR _row IN
    SELECT p.*, f.name AS faction_name,
           (SELECT m.storage_path FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_path,
           (SELECT m.kind FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_kind,
           (SELECT m.mime_type FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_mime,
           (SELECT m.width FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_width,
           (SELECT m.height FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_height,
           (SELECT m.alt_text FROM public.media m WHERE m.id = p.avatar_media_id) AS avatar_alt
    FROM public.players p
    LEFT JOIN public.factions f ON f.id = p.faction_id
    WHERE p.event_id = _source_id
    ORDER BY p.created_at
  LOOP
    _media_id := NULL;
    IF _row.avatar_path IS NOT NULL THEN
      SELECT m.id INTO _media_id FROM public.media m
      WHERE m.event_id = _new_id AND m.storage_path = _row.avatar_path
      LIMIT 1;
      IF _media_id IS NULL THEN
        INSERT INTO public.media
          (event_id, uploaded_by, storage_path, kind, mime_type, width, height, alt_text)
        VALUES
          (_new_id, _uid, _row.avatar_path, _row.avatar_kind, _row.avatar_mime,
           _row.avatar_width, _row.avatar_height, _row.avatar_alt)
        RETURNING id INTO _media_id;
      END IF;
    END IF;

    INSERT INTO public.players
      (event_id, display_name, faction_id, login_code, avatar_media_id, cap_override)
    VALUES (
      _new_id,
      _row.display_name,
      (SELECT nf.id FROM public.factions nf
        WHERE nf.event_id = _new_id AND nf.name = _row.faction_name LIMIT 1),
      public.generate_login_code(),
      _media_id,
      _row.cap_override);
  END LOOP;

  RETURN _new_id;
END
$function$;

REVOKE ALL ON FUNCTION public.restart_event(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restart_event(uuid, text) TO authenticated;
