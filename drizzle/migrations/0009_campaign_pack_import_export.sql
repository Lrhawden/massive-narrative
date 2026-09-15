ALTER TABLE public.media ALTER COLUMN storage_path DROP NOT NULL;
ALTER TABLE public.media ADD COLUMN ref text;
ALTER TABLE public.media ADD COLUMN pending_upload boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX media_event_ref_idx ON public.media (event_id, ref) WHERE ref IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_login_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  _code text;
  _i integer;
BEGIN
  LOOP
    _code := '';
    FOR _i IN 1..6 LOOP
      _code := _code || substr(_alphabet, 1 + floor(random() * length(_alphabet))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.players WHERE login_code = _code);
  END LOOP;
  RETURN _code;
END;
$$;

CREATE OR REPLACE FUNCTION public.import_campaign(_event_id uuid, _payload jsonb, _dry_run boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _warnings text[] := '{}';
  _c jsonb := '{}'::jsonb;
  _s jsonb := '{}'::jsonb;
  _placeholders integer := 0;
  _row jsonb;
  _item jsonb;
  _new_id uuid;
  _ref_id uuid;
  _faction_id uuid;
  _player_id uuid;
  _system_id uuid;
  _sender_id uuid;
  _title text;
  _name text;
  _status text;
  _pos integer;
  n_factions integer := 0; k_factions integer := 0;
  n_systems integer := 0; k_systems integer := 0;
  n_players integer := 0; k_players integer := 0;
  n_media integer := 0; k_media integer := 0;
  n_senders integer := 0; k_senders integer := 0;
  n_defs integer := 0; k_defs integer := 0;
  n_objs integer := 0; k_objs integer := 0;
  n_posts integer := 0; k_posts integer := 0;
  n_matches integer := 0; k_matches integer := 0;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF _payload IS NULL OR jsonb_typeof(_payload) <> 'object' THEN
    RAISE EXCEPTION 'The pack must be a JSON object';
  END IF;

  BEGIN
    -- FACTIONS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'factions', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'name', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A faction in the pack has no name and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.factions WHERE event_id = _event_id AND name = _name) THEN
        k_factions := k_factions + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.factions (event_id, name, colour)
      VALUES (_event_id, _name, COALESCE(NULLIF(_row ->> 'colour', ''), '#c9a227'));
      n_factions := n_factions + 1;
    END LOOP;

    -- GAME SYSTEMS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'game_systems', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'name', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A game system in the pack has no name and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.game_systems WHERE event_id = _event_id AND name = _name) THEN
        k_systems := k_systems + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.game_systems (event_id, name, sort_order)
      VALUES (_event_id, _name, COALESCE((_row ->> 'sort_order')::int, 0));
      n_systems := n_systems + 1;
    END LOOP;

    -- PLAYERS (codes are generated here; packs never carry them)
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'players', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'display_name', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A player in the pack has no display name and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.players WHERE event_id = _event_id AND display_name = _name) THEN
        k_players := k_players + 1;
        CONTINUE;
      END IF;
      _faction_id := NULL;
      IF NULLIF(_row ->> 'faction', '') IS NOT NULL THEN
        SELECT id INTO _faction_id FROM public.factions
        WHERE event_id = _event_id AND name = _row ->> 'faction' LIMIT 1;
        IF _faction_id IS NULL THEN
          _warnings := _warnings || format('Faction %L not found for player %L', _row ->> 'faction', _name);
        END IF;
      END IF;
      INSERT INTO public.players (event_id, display_name, faction_id, login_code)
      VALUES (_event_id, _name, _faction_id, public.generate_login_code());
      n_players := n_players + 1;
    END LOOP;

    -- MEDIA placeholders
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'media', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'ref', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A media entry in the pack has no ref and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.media WHERE event_id = _event_id AND ref = _name) THEN
        k_media := k_media + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.media (event_id, ref, kind, caption, alt_text, pending_upload, storage_path, uploaded_by)
      VALUES (
        _event_id, _name,
        CASE WHEN COALESCE(_row ->> 'kind', 'image') IN ('image','gif','video','audio')
             THEN _row ->> 'kind' ELSE 'image' END,
        NULLIF(_row ->> 'caption', ''), NULLIF(_row ->> 'alt_text', ''),
        true, NULL, auth.uid()
      );
      n_media := n_media + 1;
      _placeholders := _placeholders + 1;
    END LOOP;

    -- SENDERS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'senders', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'name', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A sender in the pack has no name and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.senders WHERE event_id = _event_id AND name = _name) THEN
        k_senders := k_senders + 1;
        CONTINUE;
      END IF;
      _ref_id := NULL;
      IF NULLIF(_row ->> 'avatar_ref', '') IS NOT NULL THEN
        SELECT id INTO _ref_id FROM public.media
        WHERE event_id = _event_id AND ref = _row ->> 'avatar_ref' LIMIT 1;
        IF _ref_id IS NULL THEN
          _warnings := _warnings || format('Media %L not found for sender %L', _row ->> 'avatar_ref', _name);
        END IF;
      END IF;
      _faction_id := NULL;
      IF NULLIF(_row ->> 'faction', '') IS NOT NULL THEN
        SELECT id INTO _faction_id FROM public.factions
        WHERE event_id = _event_id AND name = _row ->> 'faction' LIMIT 1;
        IF _faction_id IS NULL THEN
          _warnings := _warnings || format('Faction %L not found for sender %L', _row ->> 'faction', _name);
        END IF;
      END IF;
      INSERT INTO public.senders (event_id, name, title, avatar_media_id, accent_colour, faction_id)
      VALUES (_event_id, _name, NULLIF(_row ->> 'title', ''), _ref_id,
              COALESCE(NULLIF(_row ->> 'accent_colour', ''), '#c9a227'), _faction_id);
      n_senders := n_senders + 1;
    END LOOP;

    -- EFFECT DEFINITIONS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'effect_definitions', '[]'::jsonb)) LOOP
      _title := NULLIF(btrim(COALESCE(_row ->> 'title', '')), '');
      IF _title IS NULL THEN
        _warnings := _warnings || 'An effect definition in the pack has no title and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.effect_definitions WHERE event_id = _event_id AND title = _title) THEN
        k_defs := k_defs + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.effect_definitions
        (event_id, title, body, category, target_type, default_start_turn, default_duration, visibility)
      VALUES (
        _event_id, _title, NULLIF(_row ->> 'body', ''),
        COALESCE(NULLIF(_row ->> 'category', ''), 'narrative'),
        COALESCE(NULLIF(_row ->> 'target_type', ''), 'all'),
        COALESCE((_row ->> 'default_start_turn')::int, 1),
        (_row ->> 'default_duration')::int,
        COALESCE(NULLIF(_row ->> 'visibility', ''), 'public')
      );
      n_defs := n_defs + 1;
    END LOOP;

    -- OBJECTIVES
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'objectives', '[]'::jsonb)) LOOP
      _title := NULLIF(btrim(COALESCE(_row ->> 'title', '')), '');
      IF _title IS NULL THEN
        _warnings := _warnings || 'An objective in the pack has no title and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.objectives WHERE event_id = _event_id AND title = _title) THEN
        k_objs := k_objs + 1;
        CONTINUE;
      END IF;
      _faction_id := NULL;
      IF NULLIF(_row ->> 'faction', '') IS NOT NULL THEN
        SELECT id INTO _faction_id FROM public.factions
        WHERE event_id = _event_id AND name = _row ->> 'faction' LIMIT 1;
        IF _faction_id IS NULL THEN
          _warnings := _warnings || format('Faction %L not found for objective %L', _row ->> 'faction', _title);
        END IF;
      END IF;
      _player_id := NULL;
      IF NULLIF(_row ->> 'assigned_player', '') IS NOT NULL THEN
        SELECT id INTO _player_id FROM public.players
        WHERE event_id = _event_id AND display_name = _row ->> 'assigned_player' LIMIT 1;
        IF _player_id IS NULL THEN
          _warnings := _warnings || format('Player %L not found for objective %L', _row ->> 'assigned_player', _title);
        END IF;
      END IF;
      INSERT INTO public.objectives
        (event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status)
      VALUES (
        _event_id, _title, NULLIF(_row ->> 'body', ''),
        COALESCE((_row ->> 'points')::int, 0),
        COALESCE(NULLIF(_row ->> 'visibility', ''), 'public'),
        _faction_id, _player_id, 'open'
      );
      n_objs := n_objs + 1;
    END LOOP;

    -- POSTS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'posts', '[]'::jsonb)) LOOP
      _title := NULLIF(btrim(COALESCE(_row ->> 'title', '')), '');
      IF _title IS NULL THEN
        _warnings := _warnings || 'A dispatch in the pack has no title and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.posts WHERE event_id = _event_id AND title = _title) THEN
        k_posts := k_posts + 1;
        CONTINUE;
      END IF;
      _sender_id := NULL;
      IF NULLIF(_row ->> 'sender', '') IS NOT NULL THEN
        SELECT id INTO _sender_id FROM public.senders
        WHERE event_id = _event_id AND name = _row ->> 'sender' LIMIT 1;
        IF _sender_id IS NULL THEN
          _warnings := _warnings || format('Sender %L not found for post %L', _row ->> 'sender', _title);
        END IF;
      END IF;
      _faction_id := NULL;
      IF NULLIF(_row ->> 'target_faction', '') IS NOT NULL THEN
        SELECT id INTO _faction_id FROM public.factions
        WHERE event_id = _event_id AND name = _row ->> 'target_faction' LIMIT 1;
        IF _faction_id IS NULL THEN
          _warnings := _warnings || format('Faction %L not found for post %L', _row ->> 'target_faction', _title);
        END IF;
      END IF;
      _player_id := NULL;
      IF NULLIF(_row ->> 'target_player', '') IS NOT NULL THEN
        SELECT id INTO _player_id FROM public.players
        WHERE event_id = _event_id AND display_name = _row ->> 'target_player' LIMIT 1;
        IF _player_id IS NULL THEN
          _warnings := _warnings || format('Player %L not found for post %L', _row ->> 'target_player', _title);
        END IF;
      END IF;
      _ref_id := NULL;
      IF NULLIF(_row ->> 'hero_media_ref', '') IS NOT NULL THEN
        SELECT id INTO _ref_id FROM public.media
        WHERE event_id = _event_id AND ref = _row ->> 'hero_media_ref' LIMIT 1;
        IF _ref_id IS NULL THEN
          _warnings := _warnings || format('Media %L not found for post %L', _row ->> 'hero_media_ref', _title);
        END IF;
      END IF;
      _status := CASE WHEN _row ->> 'status' = 'queued' THEN 'queued' ELSE 'draft' END;

      INSERT INTO public.posts
        (event_id, author_id, title, body, sender_id, mode, fires_on_turn,
         target_type, target_faction_id, target_player_id, status, sent_at,
         hero_media_id, reveal_mode, reveal_delay_ms)
      VALUES (
        _event_id, auth.uid(), _title, NULLIF(_row ->> 'body', ''), _sender_id,
        CASE WHEN (_row ->> 'fires_on_turn') IS NOT NULL THEN 'scheduled' ELSE 'manual' END,
        (_row ->> 'fires_on_turn')::int,
        CASE WHEN COALESCE(_row ->> 'target_type', 'all') IN ('all','faction','player','staff')
             THEN _row ->> 'target_type' ELSE 'all' END,
        _faction_id, _player_id, _status, NULL,
        _ref_id,
        CASE WHEN COALESCE(_row ->> 'reveal_mode', 'instant') IN ('instant','media_first','media_only')
             THEN COALESCE(_row ->> 'reveal_mode', 'instant') ELSE 'instant' END,
        COALESCE((_row ->> 'reveal_delay_ms')::int, 2500)
      )
      RETURNING id INTO _new_id;
      n_posts := n_posts + 1;

      _pos := 0;
      FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_row -> 'attachment_refs', '[]'::jsonb)) LOOP
        SELECT id INTO _ref_id FROM public.media
        WHERE event_id = _event_id AND ref = (_item #>> '{}') LIMIT 1;
        IF _ref_id IS NULL THEN
          _warnings := _warnings || format('Media %L not found for post %L', _item #>> '{}', _title);
          CONTINUE;
        END IF;
        INSERT INTO public.post_media (post_id, media_id, position)
        VALUES (_new_id, _ref_id, _pos)
        ON CONFLICT (post_id, media_id) DO NOTHING;
        _pos := _pos + 1;
      END LOOP;
    END LOOP;

    -- MATCHES
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> 'matches', '[]'::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> 'name', '')), '');
      IF _name IS NULL THEN
        _warnings := _warnings || 'A match in the pack has no name and was skipped';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.matches WHERE event_id = _event_id AND name = _name) THEN
        k_matches := k_matches + 1;
        CONTINUE;
      END IF;
      _system_id := NULL;
      IF NULLIF(_row ->> 'system', '') IS NOT NULL THEN
        SELECT id INTO _system_id FROM public.game_systems
        WHERE event_id = _event_id AND name = _row ->> 'system' LIMIT 1;
        IF _system_id IS NULL THEN
          _warnings := _warnings || format('Game system %L not found for match %L', _row ->> 'system', _name);
        END IF;
      END IF;
      INSERT INTO public.matches (event_id, system_id, name, mission, status)
      VALUES (_event_id, _system_id, _name, NULLIF(_row ->> 'mission', ''), 'pending')
      RETURNING id INTO _new_id;
      n_matches := n_matches + 1;

      FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_row -> 'participants', '[]'::jsonb)) LOOP
        SELECT id INTO _player_id FROM public.players
        WHERE event_id = _event_id AND display_name = _item ->> 'player' LIMIT 1;
        IF _player_id IS NULL THEN
          _warnings := _warnings || format('Player %L not found for match %L', _item ->> 'player', _name);
          CONTINUE;
        END IF;
        INSERT INTO public.match_participants (match_id, player_id, role)
        VALUES (_new_id, _player_id, COALESCE(NULLIF(_item ->> 'role', ''), 'player'));
      END LOOP;
    END LOOP;

    IF _dry_run THEN
      RAISE EXCEPTION 'DRY_RUN_ROLLBACK';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'DRY_RUN_ROLLBACK' THEN
      RAISE;
    END IF;
  END;

  _c := jsonb_build_object(
    'factions', n_factions, 'game_systems', n_systems, 'players', n_players,
    'media', n_media, 'senders', n_senders, 'effect_definitions', n_defs,
    'objectives', n_objs, 'posts', n_posts, 'matches', n_matches
  );
  _s := jsonb_build_object(
    'factions', k_factions, 'game_systems', k_systems, 'players', k_players,
    'media', k_media, 'senders', k_senders, 'effect_definitions', k_defs,
    'objectives', k_objs, 'posts', k_posts, 'matches', k_matches
  );

  RETURN jsonb_build_object(
    'dry_run', _dry_run,
    'created', _c,
    'skipped', _s,
    'media_placeholders', _placeholders,
    'warnings', to_jsonb(_warnings)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.export_campaign(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _name text;
  _out jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  SELECT name INTO _name FROM public.events WHERE id = _event_id;
  IF _name IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  SELECT jsonb_build_object(
    'pack_version', 1,
    'name', _name,
    'factions', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', f.name, 'colour', f.colour) ORDER BY f.name)
      FROM public.factions f WHERE f.event_id = _event_id), '[]'::jsonb),
    'game_systems', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', g.name, 'sort_order', g.sort_order) ORDER BY g.sort_order, g.name)
      FROM public.game_systems g WHERE g.event_id = _event_id), '[]'::jsonb),
    'players', '[]'::jsonb,
    'media', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'ref', COALESCE(m.ref, m.id::text), 'kind', m.kind,
        'caption', m.caption, 'alt_text', m.alt_text) ORDER BY m.created_at)
      FROM public.media m WHERE m.event_id = _event_id), '[]'::jsonb),
    'senders', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'name', s.name, 'title', s.title, 'accent_colour', s.accent_colour,
        'avatar_ref', (SELECT COALESCE(am.ref, am.id::text) FROM public.media am WHERE am.id = s.avatar_media_id),
        'faction', (SELECT sf.name FROM public.factions sf WHERE sf.id = s.faction_id)) ORDER BY s.name)
      FROM public.senders s WHERE s.event_id = _event_id), '[]'::jsonb),
    'effect_definitions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'title', d.title, 'body', d.body, 'category', d.category, 'target_type', d.target_type,
        'default_start_turn', d.default_start_turn, 'default_duration', d.default_duration,
        'visibility', d.visibility) ORDER BY d.title)
      FROM public.effect_definitions d WHERE d.event_id = _event_id), '[]'::jsonb),
    'objectives', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'title', o.title, 'body', o.body, 'points', o.points, 'visibility', o.visibility,
        'faction', (SELECT of.name FROM public.factions of WHERE of.id = o.assigned_faction_id)) ORDER BY o.created_at)
      FROM public.objectives o
      WHERE o.event_id = _event_id AND o.visibility IN ('public','faction') AND o.assigned_player_id IS NULL), '[]'::jsonb),
    'posts', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'title', p.title, 'body', p.body,
        'sender', (SELECT ps.name FROM public.senders ps WHERE ps.id = p.sender_id),
        'target_type', p.target_type,
        'target_faction', (SELECT pf.name FROM public.factions pf WHERE pf.id = p.target_faction_id),
        'fires_on_turn', p.fires_on_turn,
        'status', CASE WHEN p.status = 'queued' THEN 'queued' ELSE 'draft' END,
        'hero_media_ref', (SELECT COALESCE(hm.ref, hm.id::text) FROM public.media hm WHERE hm.id = p.hero_media_id),
        'reveal_mode', p.reveal_mode,
        'reveal_delay_ms', p.reveal_delay_ms,
        'attachment_refs', COALESCE((SELECT jsonb_agg(COALESCE(am.ref, am.id::text) ORDER BY pm.position)
          FROM public.post_media pm JOIN public.media am ON am.id = pm.media_id
          WHERE pm.post_id = p.id), '[]'::jsonb)) ORDER BY p.created_at)
      FROM public.posts p
      WHERE p.event_id = _event_id AND p.target_type <> 'player'), '[]'::jsonb),
    'matches', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'name', mt.name, 'mission', mt.mission,
        'system', (SELECT gs.name FROM public.game_systems gs WHERE gs.id = mt.system_id),
        'participants', '[]'::jsonb) ORDER BY mt.created_at)
      FROM public.matches mt WHERE mt.event_id = _event_id), '[]'::jsonb)
  ) INTO _out;

  RETURN _out;
END;
$$;