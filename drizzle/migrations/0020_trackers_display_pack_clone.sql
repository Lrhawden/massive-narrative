CREATE OR REPLACE FUNCTION public.display_trackers(_event_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(row ORDER BY sort_order, name), '[]'::jsonb)
  FROM (
    SELECT t.sort_order, t.name, jsonb_build_object(
      'id', t.id, 'name', t.name, 'kind', t.kind, 'scope', t.scope,
      'target', t.target, 'states', t.states,
      'values', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'faction_id', f.id, 'faction', f.name, 'colour', f.colour,
                 'value', COALESCE(v.value, 0)) ORDER BY f.name)
        FROM public.factions f
        LEFT JOIN public.tracker_values v ON v.tracker_id = t.id AND v.faction_id = f.id
        WHERE t.kind = 'counter' AND t.scope = 'faction' AND f.event_id = t.event_id
      ), '[]'::jsonb),
      'global_value', CASE WHEN t.kind = 'counter' AND t.scope = 'global'
        THEN COALESCE((SELECT v.value FROM public.tracker_values v
                        WHERE v.tracker_id = t.id AND v.faction_id IS NULL), 0) END,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', i.id,
                 'hidden', i.hidden,
                 'label', CASE WHEN i.hidden THEN NULL ELSE i.label END,
                 'state', CASE WHEN i.hidden THEN NULL ELSE i.state END,
                 'held_by_name', CASE WHEN i.hidden THEN NULL ELSE
                   (SELECT hf.name FROM public.factions hf WHERE hf.id = i.held_by) END,
                 'held_by_colour', CASE WHEN i.hidden THEN NULL ELSE
                   (SELECT hf.colour FROM public.factions hf WHERE hf.id = i.held_by) END)
               ORDER BY i.sort_order, i.label)
        FROM public.tracker_items i WHERE i.tracker_id = t.id
      ), '[]'::jsonb)
    ) AS row
    FROM public.trackers t
    WHERE t.event_id = _event_id
      AND t.enabled AND t.show_on_display AND t.visibility = 'public'
  ) s;
$$;

DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'display_feed';

  IF position('display_trackers' in _src) = 0 THEN
    _src := replace(_src,
      '    ''active_effects'', _effects,',
      '    ''active_effects'', _effects,
    ''trackers'', public.display_trackers(_event.id),');
    EXECUTE _src;
  END IF;
END
$patch$;

DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'export_campaign';

  IF position('''trackers''' in _src) = 0 THEN
    _src := replace(
      _src,
      '    ''scoring_caps'', (SELECT jsonb_build_object(',
      '    ''trackers'', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        ''name'', tr.name, ''kind'', tr.kind, ''scope'', tr.scope, ''target'', tr.target,
        ''states'', tr.states, ''points_per_unit'', tr.points_per_unit, ''points_state'', tr.points_state,
        ''visibility'', tr.visibility, ''show_on_display'', tr.show_on_display,
        ''show_to_players'', tr.show_to_players, ''sort_order'', tr.sort_order, ''enabled'', tr.enabled,
        ''items'', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            ''label'', ti.label, ''detail'', ti.detail, ''state'', ti.state,
            ''hidden'', ti.hidden, ''sort_order'', ti.sort_order) ORDER BY ti.sort_order, ti.label)
          FROM public.tracker_items ti WHERE ti.tracker_id = tr.id), ''[]''::jsonb))
        ORDER BY tr.sort_order, tr.name)
      FROM public.trackers tr WHERE tr.event_id = _event_id), ''[]''::jsonb),
    ''scoring_caps'', (SELECT jsonb_build_object(');
    EXECUTE _src;
  END IF;
END
$patch$;

DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'import_campaign';

  IF position('n_trackers' in _src) = 0 THEN
    _src := replace(_src,
      '  n_matches integer := 0; k_matches integer := 0;',
      '  n_matches integer := 0; k_matches integer := 0;
  n_trackers integer := 0; k_trackers integer := 0;
  _tracker_id uuid;
  _first_state text;');

    _src := replace(_src,
      '    IF _dry_run THEN',
      '    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> ''trackers'', ''[]''::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> ''name'', '''')), '''');
      IF _name IS NULL THEN
        _warnings := _warnings || ''A tracker in the pack has no name and was skipped'';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.trackers WHERE event_id = _event_id AND name = _name) THEN
        k_trackers := k_trackers + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.trackers
        (event_id, name, kind, scope, target, states, points_per_unit, points_state,
         visibility, show_on_display, show_to_players, sort_order, enabled)
      VALUES (
        _event_id, _name,
        CASE WHEN COALESCE(_row ->> ''kind'', ''counter'') IN (''counter'',''item_set'')
             THEN _row ->> ''kind'' ELSE ''counter'' END,
        CASE WHEN COALESCE(_row ->> ''scope'', ''faction'') IN (''faction'',''global'')
             THEN _row ->> ''scope'' ELSE ''faction'' END,
        NULLIF(_row ->> ''target'', '''')::int,
        CASE WHEN jsonb_typeof(_row -> ''states'') = ''array'' THEN _row -> ''states'' ELSE NULL END,
        NULLIF(_row ->> ''points_per_unit'', '''')::int,
        NULLIF(_row ->> ''points_state'', ''''),
        CASE WHEN COALESCE(_row ->> ''visibility'', ''public'') IN (''public'',''faction'',''staff'')
             THEN _row ->> ''visibility'' ELSE ''public'' END,
        COALESCE((_row ->> ''show_on_display'')::boolean, true),
        COALESCE((_row ->> ''show_to_players'')::boolean, true),
        COALESCE((_row ->> ''sort_order'')::int, 0),
        COALESCE((_row ->> ''enabled'')::boolean, true))
      RETURNING id INTO _tracker_id;
      n_trackers := n_trackers + 1;

      _first_state := (_row -> ''states'' -> 0) ->> ''key'';
      _pos := 0;
      FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_row -> ''items'', ''[]''::jsonb)) LOOP
        IF NULLIF(btrim(COALESCE(_item ->> ''label'', '''')), '''') IS NULL THEN
          _warnings := _warnings || format(''An item of tracker %L has no label and was skipped'', _name);
          CONTINUE;
        END IF;
        INSERT INTO public.tracker_items (tracker_id, label, detail, state, hidden, sort_order)
        VALUES (_tracker_id, btrim(_item ->> ''label''), NULLIF(_item ->> ''detail'', ''''),
                COALESCE(NULLIF(_item ->> ''state'', ''''), _first_state, ''unknown''),
                COALESCE((_item ->> ''hidden'')::boolean, false),
                COALESCE((_item ->> ''sort_order'')::int, _pos));
        _pos := _pos + 1;
      END LOOP;
    END LOOP;

    IF _dry_run THEN');

    _src := replace(_src,
      '    ''objectives'', n_objs, ''posts'', n_posts, ''matches'', n_matches',
      '    ''objectives'', n_objs, ''posts'', n_posts, ''matches'', n_matches, ''trackers'', n_trackers');
    _src := replace(_src,
      '    ''objectives'', k_objs, ''posts'', k_posts, ''matches'', k_matches',
      '    ''objectives'', k_objs, ''posts'', k_posts, ''matches'', k_matches, ''trackers'', k_trackers');
    EXECUTE _src;
  END IF;
END
$patch$;

DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'clone_event';

  IF position('_do_trackers' in _src) = 0 THEN
    _src := replace(_src,
      '  _row record;
  _copy_id uuid;',
      '  _row record;
  _copy_id uuid;
  _do_trackers boolean := COALESCE((_opts ->> ''trackers'')::boolean, true);
  _first_state text;');

    _src := replace(_src,
      '  RETURN _new_id;',
      '  IF _do_trackers THEN
    FOR _row IN SELECT * FROM public.trackers WHERE event_id = _source_id ORDER BY sort_order LOOP
      INSERT INTO public.trackers
        (event_id, name, kind, scope, target, states, points_per_unit, points_state,
         visibility, show_on_display, show_to_players, sort_order, enabled)
      VALUES (_new_id, _row.name, _row.kind, _row.scope, _row.target, _row.states,
              _row.points_per_unit, _row.points_state, _row.visibility,
              _row.show_on_display, _row.show_to_players, _row.sort_order, _row.enabled)
      RETURNING id INTO _copy_id;

      _first_state := (_row.states -> 0) ->> ''key'';

      INSERT INTO public.tracker_items (tracker_id, label, detail, state, hidden, sort_order)
      SELECT _copy_id, i.label, i.detail, COALESCE(_first_state, i.state), i.hidden, i.sort_order
      FROM public.tracker_items i WHERE i.tracker_id = _row.id;
    END LOOP;
  END IF;

  RETURN _new_id;');
    EXECUTE _src;
  END IF;
END
$patch$;