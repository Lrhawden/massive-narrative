-- FIX 1 + 2 + 4: turn advance sends backdated posts, locks the event row,
-- and records the prior status of every effect it expires.
CREATE OR REPLACE FUNCTION public.advance_turn(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next integer;
  _expired jsonb;
  _activated uuid[];
  _released uuid[];
  _sent uuid[];
  _changes jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  -- serialise concurrent advances from multiple DMs
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  UPDATE public.events SET current_turn = current_turn + 1
  WHERE id = _event_id
  RETURNING current_turn INTO _next;

  IF _next IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  -- 2. expire effects whose window has closed, remembering what they were
  WITH done AS (
    UPDATE public.effects e SET status = 'expired'
    FROM public.effects prior
    WHERE prior.id = e.id
      AND e.event_id = _event_id
      AND e.status IN ('active', 'pending')
      AND e.duration_turns IS NOT NULL
      AND e.starts_on_turn + e.duration_turns <= _next
    RETURNING e.id AS id, prior.status AS prior_status
  )
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('id', id, 'prior_status', prior_status)),
    '[]'::jsonb
  ) INTO _expired FROM done;

  -- 3. activate pending effects that have come due
  WITH live AS (
    UPDATE public.effects SET status = 'active'
    WHERE event_id = _event_id AND status = 'pending' AND starts_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _activated FROM live;

  -- 4. release every banked score row
  WITH freed AS (
    UPDATE public.score_events SET released_on_turn = _next
    WHERE event_id = _event_id AND released_on_turn IS NULL
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _released FROM freed;

  -- 5. send queued posts due on or before this turn
  WITH out AS (
    UPDATE public.posts SET status = 'sent', sent_at = now()
    WHERE event_id = _event_id AND status = 'queued' AND fires_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _sent FROM out;

  _changes := jsonb_build_object(
    'expired_effects', _expired,
    'activated_effects', to_jsonb(_activated),
    'released_scores', to_jsonb(_released),
    'sent_posts', to_jsonb(_sent)
  );

  INSERT INTO public.turn_log (event_id, turn, changes, created_by)
  VALUES (_event_id, _next, _changes, auth.uid());

  RETURN jsonb_build_object('turn', _next, 'changes', _changes);
END;
$function$;

-- preview matches the new post rule
CREATE OR REPLACE FUNCTION public.preview_advance_turn(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next integer;
  _result jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  SELECT current_turn + 1 INTO _next FROM public.events WHERE id = _event_id;
  IF _next IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  SELECT jsonb_build_object(
    'next_turn', _next,
    'activating', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.effects
      WHERE event_id = _event_id AND status = 'pending' AND starts_on_turn <= _next), '[]'::jsonb),
    'expiring', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.effects
      WHERE event_id = _event_id AND status IN ('active', 'pending') AND duration_turns IS NOT NULL
        AND starts_on_turn + duration_turns <= _next), '[]'::jsonb),
    'posts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.posts
      WHERE event_id = _event_id AND status = 'queued' AND fires_on_turn <= _next), '[]'::jsonb),
    'banked_points', COALESCE((SELECT sum(points) FROM public.score_events
      WHERE event_id = _event_id AND released_on_turn IS NULL), 0),
    'banked_rows', (SELECT count(*) FROM public.score_events
      WHERE event_id = _event_id AND released_on_turn IS NULL)
  ) INTO _result;

  RETURN _result;
END;
$function$;

-- FIX 3 + 4: undo clears read receipts and restores recorded prior statuses
CREATE OR REPLACE FUNCTION public.undo_turn(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _log public.turn_log;
  _el jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  SELECT * INTO _log FROM public.turn_log
  WHERE event_id = _event_id ORDER BY turn DESC, created_at DESC LIMIT 1;

  IF _log.id IS NULL THEN
    RAISE EXCEPTION 'Nothing to undo';
  END IF;

  -- expired effects: old logs hold plain uuid strings, new logs hold {id, prior_status}
  FOR _el IN SELECT jsonb_array_elements(COALESCE(_log.changes -> 'expired_effects', '[]'::jsonb))
  LOOP
    IF jsonb_typeof(_el) = 'string' THEN
      UPDATE public.effects SET status = 'active' WHERE id = (_el #>> '{}')::uuid;
    ELSE
      UPDATE public.effects
      SET status = COALESCE(_el ->> 'prior_status', 'active')
      WHERE id = (_el ->> 'id')::uuid;
    END IF;
  END LOOP;

  UPDATE public.effects SET status = 'pending'
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'activated_effects'))::uuid);

  UPDATE public.score_events SET released_on_turn = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'released_scores'))::uuid);

  DELETE FROM public.post_reads
  WHERE post_id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'sent_posts'))::uuid);

  UPDATE public.posts SET status = 'queued', sent_at = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'sent_posts'))::uuid);

  UPDATE public.events SET current_turn = GREATEST(current_turn - 1, 0) WHERE id = _event_id;

  DELETE FROM public.turn_log WHERE id = _log.id;

  RETURN jsonb_build_object('turn', GREATEST(_log.turn - 1, 0));
END;
$function$;

-- NEW: clone the reusable narrative scaffolding of an event, in one transaction
CREATE OR REPLACE FUNCTION public.clone_event(_source_id uuid, _name text, _opts jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _new_id uuid;
  _uid uuid := auth.uid();
  _do_factions boolean := COALESCE((_opts ->> 'factions')::boolean, true);
  _do_systems boolean := COALESCE((_opts ->> 'systems')::boolean, true);
  _do_definitions boolean := COALESCE((_opts ->> 'definitions')::boolean, true);
  _do_senders boolean := COALESCE((_opts ->> 'senders')::boolean, true);
  _do_media boolean := COALESCE((_opts ->> 'media')::boolean, true);
  _do_objectives boolean := COALESCE((_opts ->> 'objectives')::boolean, true);
  _do_posts boolean := COALESCE((_opts ->> 'posts')::boolean, true);
  _row record;
  _copy_id uuid;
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

  INSERT INTO public.events (name, status, current_turn, created_by)
  VALUES (btrim(_name), 'setup', 0, _uid)
  RETURNING id INTO _new_id;

  INSERT INTO public.event_staff (event_id, user_id, role)
  VALUES (_new_id, _uid, 'admin');

  IF _do_factions THEN
    INSERT INTO public.factions (event_id, name, colour)
    SELECT _new_id, name, colour FROM public.factions WHERE event_id = _source_id;
  END IF;

  IF _do_systems THEN
    INSERT INTO public.game_systems (event_id, name, sort_order)
    SELECT _new_id, name, sort_order FROM public.game_systems WHERE event_id = _source_id;
  END IF;

  IF _do_definitions THEN
    INSERT INTO public.effect_definitions
      (event_id, title, body, category, target_type, default_start_turn, default_duration, visibility)
    SELECT _new_id, title, body, category, target_type, default_start_turn, default_duration, visibility
    FROM public.effect_definitions WHERE event_id = _source_id;
  END IF;

  DROP TABLE IF EXISTS _clone_media_map;
  DROP TABLE IF EXISTS _clone_sender_map;
  CREATE TEMP TABLE _clone_media_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _clone_sender_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;

  -- media rows are duplicated but point at the same stored file: nothing is re-uploaded
  FOR _row IN
    SELECT m.* FROM public.media m
    WHERE m.event_id = _source_id
      AND (
        _do_media
        OR (_do_senders AND m.id IN (
              SELECT avatar_media_id FROM public.senders
              WHERE event_id = _source_id AND avatar_media_id IS NOT NULL))
        OR (_do_posts AND m.id IN (
              SELECT pm.media_id FROM public.post_media pm
              JOIN public.posts p ON p.id = pm.post_id
              WHERE p.event_id = _source_id AND p.target_type <> 'player'))
      )
  LOOP
    INSERT INTO public.media
      (event_id, uploaded_by, storage_path, kind, mime_type, width, height,
       duration_ms, file_size, caption, alt_text)
    VALUES
      (_new_id, _uid, _row.storage_path, _row.kind, _row.mime_type, _row.width, _row.height,
       _row.duration_ms, _row.file_size, _row.caption, _row.alt_text)
    RETURNING id INTO _copy_id;
    INSERT INTO _clone_media_map (old_id, new_id) VALUES (_row.id, _copy_id);
  END LOOP;

  IF _do_senders THEN
    FOR _row IN SELECT * FROM public.senders WHERE event_id = _source_id LOOP
      INSERT INTO public.senders (event_id, name, title, avatar_media_id, accent_colour, faction_id)
      VALUES (
        _new_id,
        _row.name,
        _row.title,
        (SELECT new_id FROM _clone_media_map WHERE old_id = _row.avatar_media_id),
        _row.accent_colour,
        (SELECT nf.id FROM public.factions nf
           JOIN public.factions sf ON sf.id = _row.faction_id AND sf.name = nf.name
          WHERE nf.event_id = _new_id LIMIT 1)
      )
      RETURNING id INTO _copy_id;
      INSERT INTO _clone_sender_map (old_id, new_id) VALUES (_row.id, _copy_id);
    END LOOP;
  END IF;

  IF _do_objectives THEN
    INSERT INTO public.objectives
      (event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status)
    SELECT
      _new_id, o.title, o.body, o.points, o.visibility,
      (SELECT nf.id FROM public.factions nf
         JOIN public.factions sf ON sf.id = o.assigned_faction_id AND sf.name = nf.name
        WHERE nf.event_id = _new_id LIMIT 1),
      NULL,
      'open'
    FROM public.objectives o
    WHERE o.event_id = _source_id
      AND o.visibility IN ('public', 'faction')
      AND o.assigned_player_id IS NULL;
  END IF;

  IF _do_posts THEN
    FOR _row IN
      SELECT * FROM public.posts
      WHERE event_id = _source_id AND target_type <> 'player'
      ORDER BY created_at
    LOOP
      INSERT INTO public.posts
        (event_id, author_id, title, body, sender_id, mode, fires_on_turn,
         target_type, target_faction_id, target_player_id, status, sent_at)
      VALUES (
        _new_id, _uid, _row.title, _row.body,
        (SELECT new_id FROM _clone_sender_map WHERE old_id = _row.sender_id),
        _row.mode, _row.fires_on_turn, _row.target_type,
        (SELECT nf.id FROM public.factions nf
           JOIN public.factions sf ON sf.id = _row.target_faction_id AND sf.name = nf.name
          WHERE nf.event_id = _new_id LIMIT 1),
        NULL, 'draft', NULL
      )
      RETURNING id INTO _copy_id;

      INSERT INTO public.post_media (post_id, media_id, position)
      SELECT _copy_id, mm.new_id, pm.position
      FROM public.post_media pm
      JOIN _clone_media_map mm ON mm.old_id = pm.media_id
      WHERE pm.post_id = _row.id;
    END LOOP;
  END IF;

  RETURN _new_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.clone_event(uuid, text, jsonb) TO authenticated;
