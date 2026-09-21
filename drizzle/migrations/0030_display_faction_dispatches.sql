ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS display_show_factions boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.display_feed(_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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

  PERFORM public.sweep_posts(_event.id);

  WITH faction_order AS (
    SELECT f.id, row_number() OVER (ORDER BY f.created_at ASC, f.name ASC) - 1 AS sort_order
      FROM public.factions f
     WHERE f.event_id = _event.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', f.id, 'name', f.name, 'colour', f.colour, 'total', COALESCE(t.total, 0),
           'sort_order', fo.sort_order
         ) ORDER BY COALESCE(t.total, 0) DESC, fo.sort_order ASC), '[]'::jsonb)
    INTO _factions
  FROM public.factions f
  JOIN faction_order fo ON fo.id = f.id
  LEFT JOIN (
    SELECT faction_id, SUM(points) AS total
      FROM public.score_events
     WHERE event_id = _event.id AND released_on_turn IS NOT NULL
     GROUP BY faction_id
  ) t ON t.faction_id = f.id
  WHERE f.event_id = _event.id;

  WITH faction_order AS (
    SELECT f.id, row_number() OVER (ORDER BY f.created_at ASC, f.name ASC) - 1 AS sort_order
      FROM public.factions f
     WHERE f.event_id = _event.id
  )
  SELECT COALESCE(jsonb_agg(item ORDER BY sort_turn ASC, created_at ASC), '[]'::jsonb)
    INTO _timeline
  FROM (
    SELECT COALESCE(p.fires_on_turn, 0) AS sort_turn,
           COALESCE(p.sent_at, p.created_at) AS created_at,
           jsonb_build_object(
             'kind', 'dispatch',
             'id', p.id,
             'title', p.title,
             'body', p.body,
             'turn', p.fires_on_turn,
             'sent_at', p.sent_at,
             'target_type', p.target_type,
             'target_faction_id', p.target_faction_id,
             'faction', pf.name,
             'faction_colour', pf.colour,
             'faction_sort_order', pfo.sort_order,
             'reveal_mode', p.reveal_mode,
             'reveal_delay_ms', p.reveal_delay_ms,
             'sender', CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object(
                'name', s.name, 'title', s.title, 'accent_colour', s.accent_colour,
                'avatar', CASE WHEN av.id IS NULL THEN NULL ELSE jsonb_build_object(
                  'id', av.id, 'kind', av.kind, 'storage_path', av.storage_path, 'alt_text', av.alt_text) END
             ) END,
             'hero', CASE WHEN hm.id IS NULL THEN NULL ELSE jsonb_build_object(
                'id', hm.id, 'kind', hm.kind, 'storage_path', hm.storage_path,
                'caption', hm.caption, 'alt_text', hm.alt_text) END,
             'media', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                         'id', mm.id, 'kind', mm.kind, 'storage_path', mm.storage_path,
                         'caption', mm.caption, 'alt_text', mm.alt_text)
                       ORDER BY pm.position)
                  FROM public.post_media pm
                  JOIN public.media mm ON mm.id = pm.media_id
                 WHERE pm.post_id = p.id AND mm.storage_path IS NOT NULL), '[]'::jsonb)
           ) AS item
      FROM public.posts p
      LEFT JOIN public.senders s ON s.id = p.sender_id
      LEFT JOIN public.media av ON av.id = s.avatar_media_id
      LEFT JOIN public.media hm ON hm.id = p.hero_media_id
      LEFT JOIN public.factions pf ON pf.id = p.target_faction_id
      LEFT JOIN faction_order pfo ON pfo.id = p.target_faction_id
     WHERE p.event_id = _event.id
       AND p.status = 'sent'
       AND (
         p.target_type = 'all'
         OR (_event.display_show_factions AND p.target_type = 'faction')
       )
       AND (p.visible_from IS NULL OR p.visible_from <= now())
       AND p.deleted_at IS NULL
       AND p.archived_at IS NULL
       AND (p.pinned OR (
             (p.expires_on_turn IS NULL OR _event.current_turn < p.expires_on_turn)
             AND (p.expires_at IS NULL OR now() < p.expires_at)))

    UNION ALL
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

    UNION ALL
    SELECT mo.turn,
           mo.created_at,
           jsonb_build_object(
             'kind', 'moment', 'id', mo.id, 'turn', mo.turn,
             'body', mo.caption, 'category', mo.tag, 'pinned', mo.pinned,
             'faction', mf.name, 'faction_colour', mf.colour,
             'player', mp2.display_name,
             'hero', jsonb_build_object(
               'id', mm2.id, 'kind', mm2.kind, 'storage_path', mm2.storage_path,
               'caption', mo.caption, 'alt_text', mm2.alt_text)
           )
      FROM public.moments mo
      JOIN public.media mm2 ON mm2.id = mo.media_id
      LEFT JOIN public.factions mf ON mf.id = mo.faction_id
      LEFT JOIN public.players mp2 ON mp2.id = mo.player_id
     WHERE mo.event_id = _event.id AND NOT mo.hidden AND mm2.storage_path IS NOT NULL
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
             'turn', s.released_on_turn,
             'media', CASE WHEN om.id IS NULL THEN NULL ELSE jsonb_build_object(
               'id', om.id, 'kind', om.kind, 'storage_path', om.storage_path,
               'caption', om.caption, 'alt_text', om.alt_text) END
           ) AS item
      FROM public.score_events s
      LEFT JOIN public.objective_claims c ON c.score_event_id = s.id
      LEFT JOIN public.objectives o ON o.id = c.objective_id
      LEFT JOIN public.media om ON om.id = o.media_id
      LEFT JOIN public.players p ON p.id = COALESCE(c.player_id, s.player_id)
      LEFT JOIN public.factions f ON f.id = s.faction_id
     WHERE s.event_id = _event.id AND s.unsealed_at IS NOT NULL
  ) r;

  SELECT e2.display_token INTO _next
    FROM public.events e2
   WHERE e2.display_enabled AND e2.display_token IS NOT NULL
     AND e2.status = 'complete' AND e2.id <> _event.id
   ORDER BY e2.created_at
   LIMIT 1;

  RETURN jsonb_build_object(
    'event', jsonb_build_object(
      'id', _event.id, 'name', _event.name,
      'current_turn', _event.current_turn, 'status', _event.status,
      'final_turn', _event.final_turn,
      'display_show_factions', _event.display_show_factions,
      'outcome', CASE WHEN _event.outcome_condition_id IS NULL THEN NULL ELSE (
        SELECT jsonb_build_object(
          'id', vc.id, 'name', vc.name, 'tier', vc.tier, 'flavour', vc.flavour,
          'faction', vf.name, 'faction_colour', vf.colour,
          'turn', _event.outcome_turn, 'declared_at', _event.outcome_declared_at)
          FROM public.victory_conditions vc
          LEFT JOIN public.factions vf ON vf.id = vc.winner_faction_id
         WHERE vc.id = _event.outcome_condition_id) END),
    'factions', _factions,
    'timeline', _timeline,
    'active_effects', _effects,
    'trackers', public.display_trackers(_event.id),
    'reveal', _reveal,
    'next_token', _next
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.display_feed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.display_feed(text) TO anon, authenticated, service_role;