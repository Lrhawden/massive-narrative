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
  _do_trackers boolean := COALESCE((_opts ->> 'trackers')::boolean, true);
  _do_rules boolean := COALESCE((_opts ->> 'rules')::boolean, true);
  _do_victory boolean := COALESCE((_opts ->> 'victory')::boolean, true);
  _do_players boolean := COALESCE((_opts ->> 'players')::boolean, true);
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

  UPDATE public.events t SET
    player_cap_enabled = s.player_cap_enabled,
    player_cap = s.player_cap,
    player_turn_cap_enabled = s.player_turn_cap_enabled,
    player_turn_cap = s.player_turn_cap,
    player_share_cap_enabled = s.player_share_cap_enabled,
    player_share_cap = s.player_share_cap,
    faction_cap_enabled = s.faction_cap_enabled,
    faction_cap = s.faction_cap
  FROM public.events s
  WHERE t.id = _new_id AND s.id = _source_id;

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
        OR (_do_posts AND m.id IN (
              SELECT hero_media_id FROM public.posts
              WHERE event_id = _source_id
                AND hero_media_id IS NOT NULL))
      )
  LOOP
    INSERT INTO public.media
      (event_id, uploaded_by, storage_path, kind, mime_type, width, height,
       duration_ms, file_size, caption, alt_text, ref)
    VALUES
      (_new_id, _uid, _row.storage_path, _row.kind, _row.mime_type, _row.width, _row.height,
       _row.duration_ms, _row.file_size, _row.caption, _row.alt_text, _row.ref)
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

  DROP TABLE IF EXISTS _clone_player_map;
  CREATE TEMP TABLE _clone_player_map (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;

  -- players: same name and faction, fresh login code; no portrait, sign-in, or scores
  IF _do_players THEN
    FOR _row IN SELECT * FROM public.players WHERE event_id = _source_id ORDER BY created_at LOOP
      INSERT INTO public.players (event_id, display_name, faction_id, login_code, cap_override)
      VALUES (
        _new_id, _row.display_name,
        (SELECT nf.id FROM public.factions nf
           JOIN public.factions sf ON sf.id = _row.faction_id AND sf.name = nf.name
          WHERE nf.event_id = _new_id LIMIT 1),
        public.generate_login_code(),
        _row.cap_override)
      RETURNING id INTO _copy_id;
      INSERT INTO _clone_player_map (old_id, new_id) VALUES (_row.id, _copy_id);
    END LOOP;
  END IF;

  IF _do_objectives THEN
    INSERT INTO public.objectives
      (event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status, claim_limit, media_id)
    SELECT
      _new_id, o.title, o.body, o.points, o.visibility,
      (SELECT nf.id FROM public.factions nf
         JOIN public.factions sf ON sf.id = o.assigned_faction_id AND sf.name = nf.name
        WHERE nf.event_id = _new_id LIMIT 1),
      pm.new_id,
      'open',
      o.claim_limit,
      (SELECT new_id FROM _clone_media_map WHERE old_id = o.media_id)
    FROM public.objectives o
    LEFT JOIN _clone_player_map pm ON pm.old_id = o.assigned_player_id
    WHERE o.event_id = _source_id
      AND (o.assigned_player_id IS NULL OR pm.new_id IS NOT NULL);
  END IF;

  IF _do_posts THEN
    FOR _row IN
      SELECT * FROM public.posts
      WHERE event_id = _source_id AND target_type <> 'player'
      ORDER BY created_at
    LOOP
      INSERT INTO public.posts
        (event_id, author_id, title, body, sender_id, hero_media_id, reveal_mode, reveal_delay_ms,
         mode, fires_on_turn, expires_on_turn, pinned, visible_from, expires_at,
         archived_at, deleted_at,
         target_type, target_faction_id, target_player_id, status, sent_at)
      VALUES (
        _new_id, _uid, _row.title, _row.body,
        (SELECT new_id FROM _clone_sender_map WHERE old_id = _row.sender_id),
        (SELECT new_id FROM _clone_media_map WHERE old_id = _row.hero_media_id),
        _row.reveal_mode, _row.reveal_delay_ms,
        _row.mode, _row.fires_on_turn,
        _row.expires_on_turn, _row.pinned, _row.visible_from, _row.expires_at,
        NULL, NULL, _row.target_type,
        (SELECT nf.id FROM public.factions nf
           JOIN public.factions sf ON sf.id = _row.target_faction_id AND sf.name = nf.name
          WHERE nf.event_id = _new_id LIMIT 1),
        NULL,
        CASE WHEN _row.fires_on_turn IS NOT NULL THEN 'queued' ELSE 'draft' END,
        NULL
      )
      RETURNING id INTO _copy_id;

      INSERT INTO public.post_media (post_id, media_id, position)
      SELECT _copy_id, mm.new_id, pm.position
      FROM public.post_media pm
      JOIN _clone_media_map mm ON mm.old_id = pm.media_id
      WHERE pm.post_id = _row.id;
    END LOOP;
  END IF;

  IF _do_trackers THEN
    FOR _row IN SELECT * FROM public.trackers WHERE event_id = _source_id ORDER BY sort_order LOOP
      INSERT INTO public.trackers
        (event_id, name, kind, scope, target, states, points_per_unit, points_state,
         visibility, show_on_display, show_to_players, sort_order, enabled)
      VALUES (_new_id, _row.name, _row.kind, _row.scope, _row.target, _row.states,
              _row.points_per_unit, _row.points_state, _row.visibility,
              _row.show_on_display, _row.show_to_players, _row.sort_order, _row.enabled)
      RETURNING id INTO _copy_id;

      INSERT INTO public.tracker_items (tracker_id, label, detail, state, held_by, hidden, sort_order)
      SELECT _copy_id, i.label, i.detail, i.state,
             (SELECT nf.id FROM public.factions nf
                JOIN public.factions sf ON sf.id = i.held_by AND sf.name = nf.name
               WHERE nf.event_id = _new_id LIMIT 1),
             i.hidden, i.sort_order
      FROM public.tracker_items i WHERE i.tracker_id = _row.id;
    END LOOP;
  END IF;

  IF _do_rules THEN
    INSERT INTO public.rules_entries
      (event_id, category, title, summary, body, stat_block, media_id, visibility,
       faction_id, available_from_turn, enabled, pinned, sort_order)
    SELECT _new_id, r.category, r.title, r.summary, r.body, r.stat_block,
           (SELECT new_id FROM _clone_media_map WHERE old_id = r.media_id),
           r.visibility,
           (SELECT nf.id FROM public.factions nf
              JOIN public.factions sf ON sf.id = r.faction_id AND sf.name = nf.name
             WHERE nf.event_id = _new_id LIMIT 1),
           r.available_from_turn, r.enabled, r.pinned, r.sort_order
    FROM public.rules_entries r WHERE r.event_id = _source_id;
  END IF;

  IF _do_victory THEN
    FOR _row IN SELECT * FROM public.victory_conditions
                 WHERE event_id = _source_id ORDER BY sort_order LOOP
      INSERT INTO public.victory_conditions
        (event_id, name, tier, winner_faction_id, flavour, check_from_turn,
         post_ids, post_delay_seconds, auto_check, sort_order, enabled)
      VALUES (
        _new_id, _row.name, _row.tier,
        (SELECT nf.id FROM public.factions nf
           JOIN public.factions sf ON sf.id = _row.winner_faction_id AND sf.name = nf.name
          WHERE nf.event_id = _new_id LIMIT 1),
        _row.flavour, _row.check_from_turn,
        COALESCE((
          SELECT array_agg(np.id ORDER BY u.idx)
            FROM unnest(_row.post_ids) WITH ORDINALITY AS u(pid, idx)
            JOIN public.posts sp ON sp.id = u.pid
            JOIN public.posts np ON np.event_id = _new_id AND np.title = sp.title
        ), '{}'::uuid[]),
        _row.post_delay_seconds, _row.auto_check, _row.sort_order, _row.enabled);
    END LOOP;
  END IF;

  RETURN _new_id;
END;
$function$;