CREATE OR REPLACE FUNCTION public.export_campaign(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'players', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'display_name', pl.display_name,
        'faction', (SELECT plf.name FROM public.factions plf WHERE plf.id = pl.faction_id)) ORDER BY pl.display_name)
      FROM public.players pl WHERE pl.event_id = _event_id), '[]'::jsonb),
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
        'claim_limit', o.claim_limit,
        'faction', (SELECT of.name FROM public.factions of WHERE of.id = o.assigned_faction_id),
        'assigned_player', (SELECT op.display_name FROM public.players op WHERE op.id = o.assigned_player_id)) ORDER BY o.created_at)
      FROM public.objectives o
      WHERE o.event_id = _event_id), '[]'::jsonb),
    'posts', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'title', p.title, 'body', p.body,
        'sender', (SELECT ps.name FROM public.senders ps WHERE ps.id = p.sender_id),
        'target_type', p.target_type,
        'target_faction', (SELECT pf.name FROM public.factions pf WHERE pf.id = p.target_faction_id),
        'fires_on_turn', p.fires_on_turn,
        'expires_on_turn', p.expires_on_turn,
        'pinned', p.pinned,
        'visible_from', p.visible_from,
        'expires_at', p.expires_at,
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
      FROM public.matches mt WHERE mt.event_id = _event_id), '[]'::jsonb),
    'trackers', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'name', tr.name, 'kind', tr.kind, 'scope', tr.scope, 'target', tr.target,
        'states', tr.states, 'points_per_unit', tr.points_per_unit, 'points_state', tr.points_state,
        'visibility', tr.visibility, 'show_on_display', tr.show_on_display,
        'show_to_players', tr.show_to_players, 'sort_order', tr.sort_order, 'enabled', tr.enabled,
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'label', ti.label, 'detail', ti.detail, 'state', ti.state,
            'hidden', ti.hidden, 'sort_order', ti.sort_order) ORDER BY ti.sort_order, ti.label)
          FROM public.tracker_items ti WHERE ti.tracker_id = tr.id), '[]'::jsonb))
        ORDER BY tr.sort_order, tr.name)
      FROM public.trackers tr WHERE tr.event_id = _event_id), '[]'::jsonb),
    'rules_entries', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'category', re.category, 'title', re.title, 'summary', re.summary,
        'body', re.body, 'stat_block', re.stat_block,
        'visibility', re.visibility,
        'faction', (SELECT rf.name FROM public.factions rf WHERE rf.id = re.faction_id),
        'media_ref', (SELECT COALESCE(rm.ref, rm.id::text) FROM public.media rm WHERE rm.id = re.media_id),
        'available_from_turn', re.available_from_turn, 'enabled', re.enabled,
        'pinned', re.pinned, 'sort_order', re.sort_order)
        ORDER BY re.category, re.sort_order, re.title)
      FROM public.rules_entries re WHERE re.event_id = _event_id), '[]'::jsonb),
    'victory_conditions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'name', vc.name, 'tier', vc.tier,
        'winner_faction', (SELECT wf.name FROM public.factions wf WHERE wf.id = vc.winner_faction_id),
        'flavour', vc.flavour, 'check_from_turn', vc.check_from_turn,
        'post_delay_seconds', vc.post_delay_seconds, 'auto_check', vc.auto_check,
        'sort_order', vc.sort_order, 'enabled', vc.enabled,
        'post_titles', COALESCE((SELECT jsonb_agg(vp.title ORDER BY u.idx)
            FROM unnest(vc.post_ids) WITH ORDINALITY AS u(pid, idx)
            JOIN public.posts vp ON vp.id = u.pid), '[]'::jsonb))
        ORDER BY vc.sort_order, vc.name)
      FROM public.victory_conditions vc WHERE vc.event_id = _event_id), '[]'::jsonb),
    'scoring_caps', (SELECT jsonb_build_object(
        'player_cap_enabled', e.player_cap_enabled,
        'player_cap', e.player_cap,
        'player_turn_cap_enabled', e.player_turn_cap_enabled,
        'player_turn_cap', e.player_turn_cap,
        'player_share_cap_enabled', e.player_share_cap_enabled,
        'player_share_cap', e.player_share_cap,
        'faction_cap_enabled', e.faction_cap_enabled,
        'faction_cap', e.faction_cap)
      FROM public.events e WHERE e.id = _event_id)
  ) INTO _out;

  RETURN _out;
END;
$function$;