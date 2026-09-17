-- Dispatch lifecycle: expiry, pinning, archiving, soft delete, timed release.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS expires_on_turn integer,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS visible_from timestamptz;

CREATE INDEX IF NOT EXISTS posts_lifecycle_idx
  ON public.posts (event_id, status, archived_at, deleted_at);

-- Housekeeping only: read-time filtering remains the source of truth.
CREATE OR REPLACE FUNCTION public.sweep_posts(_event_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  _n integer := 0;
BEGIN
  UPDATE public.posts
     SET archived_at = now()
   WHERE event_id = _event_id
     AND status = 'sent'
     AND NOT pinned
     AND archived_at IS NULL
     AND deleted_at IS NULL
     AND expires_at IS NOT NULL
     AND expires_at <= now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END
$fn$;

GRANT EXECUTE ON FUNCTION public.sweep_posts(uuid) TO authenticated, anon;

-- Staff-only permanent removal, including read receipts.
CREATE OR REPLACE FUNCTION public.hard_delete_post(_post_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  _event uuid;
BEGIN
  SELECT event_id INTO _event FROM public.posts WHERE id = _post_id;
  IF _event IS NULL THEN
    RAISE EXCEPTION 'Dispatch not found';
  END IF;
  IF NOT public.is_event_staff(_event) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  DELETE FROM public.post_reads WHERE post_id = _post_id;
  DELETE FROM public.post_media WHERE post_id = _post_id;
  DELETE FROM public.posts WHERE id = _post_id;
END
$fn$;

GRANT EXECUTE ON FUNCTION public.hard_delete_post(uuid) TO authenticated;

-- Players never see deleted, unreleased or unsent dispatches.
DROP POLICY IF EXISTS "posts player read" ON public.posts;
CREATE POLICY "posts player read" ON public.posts FOR SELECT TO authenticated
USING (
  public.is_event_staff(event_id)
  OR (
    event_id = public.my_player_event_id()
    AND status = 'sent'
    AND deleted_at IS NULL
    AND (visible_from IS NULL OR visible_from <= now())
    AND (
      target_type = 'all'
      OR (target_type = 'faction' AND target_faction_id = public.my_faction_id())
      OR (target_type = 'player' AND target_player_id = public.my_player_id())
    )
  )
);

-- Turn-driven expiry inside advance_turn, reversed by undo_turn.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.advance_turn(uuid)'::regprocedure);

  before_len := length(d);
  d := replace(d, '  _sent uuid[];', '  _sent uuid[];
  _archived uuid[];');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'advance_turn declarations not found';
  END IF;

  before_len := length(d);
  d := replace(d,
'  _changes := jsonb_build_object(
    ''expired_effects'', _expired,',
'  WITH shelved AS (
    UPDATE public.posts SET archived_at = now()
    WHERE event_id = _event_id
      AND status = ''sent''
      AND NOT pinned
      AND archived_at IS NULL
      AND deleted_at IS NULL
      AND expires_on_turn IS NOT NULL
      AND expires_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), ''{}'') INTO _archived FROM shelved;

  _changes := jsonb_build_object(
    ''archived_posts'', to_jsonb(_archived),
    ''expired_effects'', _expired,');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'advance_turn changes block not found';
  END IF;
  EXECUTE d;
END $mig$;

DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.undo_turn(uuid)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'  UPDATE public.events SET current_turn = GREATEST(current_turn - 1, 0) WHERE id = _event_id;',
'  UPDATE public.posts SET archived_at = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(COALESCE(_log.changes -> ''archived_posts'', ''[]''::jsonb)))::uuid);

  UPDATE public.events SET current_turn = GREATEST(current_turn - 1, 0) WHERE id = _event_id;');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'undo_turn turn decrement not found';
  END IF;
  EXECUTE d;
END $mig$;

-- The display loop shows the current arc only, and sweeps as it reads.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.display_feed(text)'::regprocedure);

  before_len := length(d);
  d := replace(d, ' STABLE SECURITY DEFINER', ' SECURITY DEFINER');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'display_feed volatility marker not found';
  END IF;

  before_len := length(d);
  d := replace(d,
'  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           ''id'', f.id, ''name'', f.name, ''colour'', f.colour',
'  PERFORM public.sweep_posts(_event.id);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           ''id'', f.id, ''name'', f.name, ''colour'', f.colour');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'display_feed factions block not found';
  END IF;

  before_len := length(d);
  d := replace(d,
'     WHERE p.event_id = _event.id AND p.status = ''sent'' AND p.target_type = ''all''',
'     WHERE p.event_id = _event.id AND p.status = ''sent'' AND p.target_type = ''all''
       AND p.deleted_at IS NULL
       AND p.archived_at IS NULL
       AND (p.visible_from IS NULL OR p.visible_from <= now())
       AND (p.pinned OR (
             (p.expires_on_turn IS NULL OR _event.current_turn < p.expires_on_turn)
             AND (p.expires_at IS NULL OR now() < p.expires_at)))');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'display_feed posts filter not found';
  END IF;
  EXECUTE d;
END $mig$;

-- Lifecycle settings travel with a clone, but a clone starts with a clean feed.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.clone_event(uuid,text,jsonb)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'      INSERT INTO public.posts
        (event_id, author_id, title, body, sender_id, mode, fires_on_turn,
         target_type, target_faction_id, target_player_id, status, sent_at)
      VALUES (
        _new_id, _uid, _row.title, _row.body,
        (SELECT new_id FROM _clone_sender_map WHERE old_id = _row.sender_id),
        _row.mode, _row.fires_on_turn, _row.target_type,',
'      INSERT INTO public.posts
        (event_id, author_id, title, body, sender_id, mode, fires_on_turn,
         expires_on_turn, pinned, visible_from, expires_at,
         archived_at, deleted_at,
         target_type, target_faction_id, target_player_id, status, sent_at)
      VALUES (
        _new_id, _uid, _row.title, _row.body,
        (SELECT new_id FROM _clone_sender_map WHERE old_id = _row.sender_id),
        _row.mode, _row.fires_on_turn,
        _row.expires_on_turn, _row.pinned, _row.visible_from, _row.expires_at,
        NULL, NULL, _row.target_type,');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'clone_event posts insert not found';
  END IF;
  EXECUTE d;
END $mig$;

-- Campaign packs carry the lifecycle fields.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.export_campaign(uuid)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'        ''fires_on_turn'', p.fires_on_turn,',
'        ''fires_on_turn'', p.fires_on_turn,
        ''expires_on_turn'', p.expires_on_turn,
        ''pinned'', p.pinned,
        ''visible_from'', p.visible_from,
        ''expires_at'', p.expires_at,');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'export_campaign posts block not found';
  END IF;
  EXECUTE d;
END $mig$;

DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.import_campaign(uuid,jsonb,boolean)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'         hero_media_id, reveal_mode, reveal_delay_ms)',
'         hero_media_id, reveal_mode, reveal_delay_ms,
         expires_on_turn, pinned, visible_from, expires_at)');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'import_campaign posts columns not found';
  END IF;

  before_len := length(d);
  d := replace(d,
'        COALESCE((_row ->> ''reveal_delay_ms'')::int, 2500)
      )
      RETURNING id INTO _new_id;
      n_posts := n_posts + 1;',
'        COALESCE((_row ->> ''reveal_delay_ms'')::int, 2500),
        NULLIF(_row ->> ''expires_on_turn'', '''')::int,
        COALESCE((_row ->> ''pinned'')::boolean, false),
        NULLIF(_row ->> ''visible_from'', '''')::timestamptz,
        NULLIF(_row ->> ''expires_at'', '''')::timestamptz
      )
      RETURNING id INTO _new_id;
      n_posts := n_posts + 1;');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'import_campaign posts values not found';
  END IF;
  EXECUTE d;
END $mig$;
