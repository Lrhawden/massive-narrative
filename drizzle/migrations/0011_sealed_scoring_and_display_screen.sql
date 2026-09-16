-- Sealed scoring -----------------------------------------------------------
ALTER TABLE public.score_events ADD COLUMN sealed boolean NOT NULL DEFAULT false;
ALTER TABLE public.score_events ADD COLUMN unsealed_at timestamptz;

CREATE OR REPLACE FUNCTION public.seal_player_score()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.visibility = 'player' THEN
    NEW.sealed := true;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS score_events_seal ON public.score_events;
CREATE TRIGGER score_events_seal BEFORE INSERT ON public.score_events
FOR EACH ROW EXECUTE FUNCTION public.seal_player_score();

-- Players may read sealed rows in their event, but only through this function,
-- which strips the reason, the objective and the claiming player.
CREATE OR REPLACE FUNCTION public.player_score_feed()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(row ORDER BY (row->>'released_on_turn')::int DESC), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'id', s.id,
      'faction_id', s.faction_id,
      'points', s.points,
      'released_on_turn', s.released_on_turn,
      'sealed', s.sealed,
      'reason', CASE WHEN s.sealed THEN NULL ELSE s.reason END
    ) AS row
    FROM public.score_events s
    WHERE s.event_id = public.my_player_event_id()
      AND s.released_on_turn IS NOT NULL
      AND (
        s.sealed
        OR s.visibility = 'public'
        OR (s.visibility = 'faction' AND s.faction_id = public.my_faction_id())
        OR (s.visibility = 'player' AND s.player_id = public.my_player_id())
      )
  ) t;
$$;

REVOKE ALL ON FUNCTION public.player_score_feed() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.player_score_feed() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reveal_sealed(_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _revealed jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Only staff for this event can reveal sealed orders';
  END IF;

  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  UPDATE public.score_events
     SET sealed = false, unsealed_at = now()
   WHERE event_id = _event_id AND sealed;

  SELECT COALESCE(jsonb_agg(item ORDER BY points ASC, created_at ASC), '[]'::jsonb)
    INTO _revealed
  FROM (
    SELECT s.points,
           s.created_at,
           jsonb_build_object(
             'score_event_id', s.id,
             'points', s.points,
             'title', COALESCE(o.title, s.reason, 'Sealed order'),
             'body', o.body,
             'player', p.display_name,
             'faction', f.name,
             'faction_colour', f.colour,
             'turn', s.released_on_turn
           ) AS item
    FROM public.score_events s
    LEFT JOIN public.objective_claims c ON c.score_event_id = s.id
    LEFT JOIN public.objectives o ON o.id = c.objective_id
    LEFT JOIN public.players p ON p.id = COALESCE(c.player_id, s.player_id)
    LEFT JOIN public.factions f ON f.id = s.faction_id
    WHERE s.event_id = _event_id AND s.unsealed_at IS NOT NULL
  ) rows;

  RETURN jsonb_build_object('revealed', _revealed, 'count', jsonb_array_length(_revealed));
END;
$$;

REVOKE ALL ON FUNCTION public.reveal_sealed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reveal_sealed(uuid) TO authenticated, service_role;

-- Public display screen ----------------------------------------------------
ALTER TABLE public.events ADD COLUMN display_token text UNIQUE;
ALTER TABLE public.events ADD COLUMN display_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.configure_display(
  _event_id uuid,
  _enabled boolean,
  _regenerate boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _token text;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Only staff for this event can change the display screen';
  END IF;

  SELECT display_token INTO _token FROM public.events WHERE id = _event_id FOR UPDATE;

  IF _token IS NULL OR _regenerate THEN
    LOOP
      _token := translate(encode(gen_random_bytes(24), 'base64'), '+/=', 'xyz');
      _token := substr(_token, 1, 24);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.events WHERE display_token = _token);
    END LOOP;
  END IF;

  UPDATE public.events
     SET display_enabled = _enabled, display_token = _token
   WHERE id = _event_id;

  RETURN jsonb_build_object('display_enabled', _enabled, 'display_token', _token);
END;
$$;

REVOKE ALL ON FUNCTION public.configure_display(uuid, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.configure_display(uuid, boolean, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.display_feed(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _event public.events;
  _factions jsonb;
  _timeline jsonb;
  _effects jsonb;
  _reveal jsonb;
  _next text;
BEGIN
  SELECT * INTO _event FROM public.events
   WHERE display_token = _token AND display_enabled LIMIT 1;
  IF _event.id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Faction totals: released rows only, sealed rows counted as points.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', f.id, 'name', f.name, 'colour', f.colour, 'total', COALESCE(t.total, 0)
         ) ORDER BY COALESCE(t.total, 0) DESC), '[]'::jsonb)
    INTO _factions
  FROM public.factions f
  LEFT JOIN (
    SELECT faction_id, SUM(points) AS total
      FROM public.score_events
     WHERE event_id = _event.id AND released_on_turn IS NOT NULL
     GROUP BY faction_id
  ) t ON t.faction_id = f.id
  WHERE f.event_id = _event.id;

  SELECT COALESCE(jsonb_agg(item ORDER BY sort_turn ASC, created_at ASC), '[]'::jsonb)
    INTO _timeline
  FROM (
    -- Dispatches to everyone
    SELECT COALESCE(p.fires_on_turn, 0) AS sort_turn,
           COALESCE(p.sent_at, p.created_at) AS created_at,
           jsonb_build_object(
             'kind', 'dispatch',
             'id', p.id,
             'title', p.title,
             'body', p.body,
             'turn', p.fires_on_turn,
             'sent_at', p.sent_at,
             'reveal_mode', p.reveal_mode,
             'reveal_delay_ms', p.reveal_delay_ms,
             'sender', CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object(
                'name', s.name, 'title', s.title, 'accent_colour', s.accent_colour,
                'avatar', CASE WHEN av.id IS NULL THEN NULL ELSE jsonb_build_object(
                  'kind', av.kind, 'storage_path', av.storage_path, 'alt_text', av.alt_text) END
             ) END,
             'hero', CASE WHEN hm.id IS NULL THEN NULL ELSE jsonb_build_object(
                'id', hm.id, 'kind', hm.kind, 'storage_path', hm.storage_path,
                'caption', hm.caption, 'alt_text', hm.alt_text) END
           ) AS item
      FROM public.posts p
      LEFT JOIN public.senders s ON s.id = p.sender_id
      LEFT JOIN public.media av ON av.id = s.avatar_media_id
      LEFT JOIN public.media hm ON hm.id = p.hero_media_id
     WHERE p.event_id = _event.id AND p.status = 'sent' AND p.target_type = 'all'

    UNION ALL
    -- Public effects
    SELECT COALESCE(e.starts_on_turn, 0),
           e.created_at,
           jsonb_build_object(
             'kind', 'effect', 'id', e.id, 'title', e.title, 'body', e.body,
             'category', e.category, 'turn', e.starts_on_turn, 'status', e.status
           )
      FROM public.effects e
     WHERE e.event_id = _event.id
       AND e.status IN ('active', 'expired')
       AND e.visibility = 'public'

    UNION ALL
    -- Scores: public rows and unsealed rows in full, sealed rows as points only
    SELECT COALESCE(sc.released_on_turn, 0),
           sc.created_at,
           CASE WHEN sc.sealed THEN
             jsonb_build_object(
               'kind', 'score', 'id', sc.id, 'sealed', true,
               'points', sc.points, 'turn', sc.released_on_turn,
               'faction', f.name, 'faction_colour', f.colour)
           ELSE
             jsonb_build_object(
               'kind', 'score', 'id', sc.id, 'sealed', false,
               'points', sc.points, 'turn', sc.released_on_turn,
               'reason', sc.reason,
               'player', pl.display_name,
               'faction', f.name, 'faction_colour', f.colour)
           END
      FROM public.score_events sc
      LEFT JOIN public.factions f ON f.id = sc.faction_id
      LEFT JOIN public.players pl ON pl.id = sc.player_id
     WHERE sc.event_id = _event.id
       AND sc.released_on_turn IS NOT NULL
       AND (sc.sealed OR sc.visibility = 'public' OR sc.unsealed_at IS NOT NULL)

    UNION ALL
    -- Approved match results
    SELECT 0,
           m.created_at,
           jsonb_build_object(
             'kind', 'match', 'id', m.id, 'title', m.name,
             'system', gs.name, 'mission', m.mission,
             'participants', COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                        'player', pp.display_name, 'role', mp.role, 'outcome', mp.outcome,
                        'faction', pf.name, 'faction_colour', pf.colour)
                      ORDER BY mp.created_at)
                 FROM public.match_participants mp
                 JOIN public.players pp ON pp.id = mp.player_id
                 LEFT JOIN public.factions pf ON pf.id = pp.faction_id
                WHERE mp.match_id = m.id), '[]'::jsonb)
           )
      FROM public.matches m
      LEFT JOIN public.game_systems gs ON gs.id = m.system_id
     WHERE m.event_id = _event.id AND m.status = 'approved'
  ) rows;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', e.id, 'title', e.title, 'body', e.body, 'category', e.category
         ) ORDER BY e.starts_on_turn), '[]'::jsonb)
    INTO _effects
  FROM public.effects e
  WHERE e.event_id = _event.id AND e.status = 'active' AND e.visibility = 'public';

  SELECT jsonb_agg(item ORDER BY points ASC, created_at ASC)
    INTO _reveal
  FROM (
    SELECT s.points, s.created_at,
           jsonb_build_object(
             'score_event_id', s.id, 'points', s.points,
             'title', COALESCE(o.title, s.reason, 'Sealed order'),
             'body', o.body,
             'player', p.display_name,
             'faction', f.name,
             'faction_colour', f.colour,
             'turn', s.released_on_turn
           ) AS item
      FROM public.score_events s
      LEFT JOIN public.objective_claims c ON c.score_event_id = s.id
      LEFT JOIN public.objectives o ON o.id = c.objective_id
      LEFT JOIN public.players p ON p.id = COALESCE(c.player_id, s.player_id)
      LEFT JOIN public.factions f ON f.id = s.faction_id
     WHERE s.event_id = _event.id AND s.unsealed_at IS NOT NULL
  ) r;

  -- The next finished campaign with a live display, so a screen left on cycles.
  SELECT e2.display_token INTO _next
    FROM public.events e2
   WHERE e2.display_enabled AND e2.display_token IS NOT NULL
     AND e2.status = 'complete' AND e2.id <> _event.id
   ORDER BY e2.created_at
   LIMIT 1;

  RETURN jsonb_build_object(
    'event', jsonb_build_object(
      'id', _event.id, 'name', _event.name,
      'current_turn', _event.current_turn, 'status', _event.status),
    'factions', _factions,
    'timeline', _timeline,
    'active_effects', _effects,
    'reveal', _reveal,
    'next_token', _next
  );
END;
$$;

REVOKE ALL ON FUNCTION public.display_feed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.display_feed(text) TO anon, authenticated, service_role;
