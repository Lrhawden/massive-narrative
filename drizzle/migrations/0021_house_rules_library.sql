-- House rules library: free-form per-event reference content.

CREATE TABLE IF NOT EXISTS public.rules_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('terrain','weapon','unit','npc','mission','general')),
  title text NOT NULL,
  summary text,
  body text NOT NULL,
  stat_block jsonb,
  media_id uuid REFERENCES public.media(id) ON DELETE SET NULL,
  visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public','faction','staff')),
  faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  available_from_turn integer,
  enabled boolean NOT NULL DEFAULT true,
  pinned boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rules_entries_event_idx
  ON public.rules_entries (event_id, category, sort_order);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rules_entries TO authenticated;
GRANT ALL ON public.rules_entries TO service_role;

ALTER TABLE public.rules_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage rules" ON public.rules_entries;
CREATE POLICY "Staff manage rules" ON public.rules_entries
  FOR ALL TO authenticated
  USING (public.is_event_staff(event_id))
  WITH CHECK (public.is_event_staff(event_id));

DROP POLICY IF EXISTS "Players read visible rules" ON public.rules_entries;
CREATE POLICY "Players read visible rules" ON public.rules_entries
  FOR SELECT TO authenticated
  USING (
    event_id = public.my_player_event_id()
    AND enabled
    AND (
      visibility = 'public'
      OR (visibility = 'faction' AND faction_id IS NOT NULL AND faction_id = public.my_faction_id())
    )
    AND (
      available_from_turn IS NULL
      OR EXISTS (
        SELECT 1 FROM public.events e
        WHERE e.id = rules_entries.event_id AND e.current_turn >= rules_entries.available_from_turn
      )
    )
  );

-- Referenced rule images stay readable for whoever may read the rule.
DROP POLICY IF EXISTS "Players read rule media" ON public.media;
CREATE POLICY "Players read rule media" ON public.media
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rules_entries r
      WHERE r.media_id = media.id
        AND (
          public.is_event_staff(r.event_id)
          OR (
            r.event_id = public.my_player_event_id()
            AND r.enabled
            AND (
              r.visibility = 'public'
              OR (r.visibility = 'faction' AND r.faction_id IS NOT NULL AND r.faction_id = public.my_faction_id())
            )
            AND (
              r.available_from_turn IS NULL
              OR EXISTS (SELECT 1 FROM public.events e WHERE e.id = r.event_id AND e.current_turn >= r.available_from_turn)
            )
          )
        )
    )
  );

-- EXPORT ------------------------------------------------------------------
DO $patch$
DECLARE
  _def text;
  _anchor text := '    ''scoring_caps'', (SELECT jsonb_build_object(';
  _add text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _def FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'export_campaign';
  IF _def IS NULL OR position(_anchor IN _def) = 0 THEN
    RAISE EXCEPTION 'export_campaign anchor missing';
  END IF;
  IF position('rules_entries' IN _def) > 0 THEN
    RETURN;
  END IF;
  _add := '    ''rules_entries'', COALESCE((SELECT jsonb_agg(jsonb_build_object(' || E'\n' ||
    '        ''category'', re.category, ''title'', re.title, ''summary'', re.summary,' || E'\n' ||
    '        ''body'', re.body, ''stat_block'', re.stat_block,' || E'\n' ||
    '        ''visibility'', re.visibility,' || E'\n' ||
    '        ''faction'', (SELECT rf.name FROM public.factions rf WHERE rf.id = re.faction_id),' || E'\n' ||
    '        ''media_ref'', (SELECT COALESCE(rm.ref, rm.id::text) FROM public.media rm WHERE rm.id = re.media_id),' || E'\n' ||
    '        ''available_from_turn'', re.available_from_turn, ''enabled'', re.enabled,' || E'\n' ||
    '        ''pinned'', re.pinned, ''sort_order'', re.sort_order)' || E'\n' ||
    '        ORDER BY re.category, re.sort_order, re.title)' || E'\n' ||
    '      FROM public.rules_entries re WHERE re.event_id = _event_id), ''[]''::jsonb),' || E'\n' || _anchor;
  EXECUTE replace(_def, _anchor, _add);
END
$patch$;

-- IMPORT ------------------------------------------------------------------
DO $patch$
DECLARE
  _def text;
  _rules_block text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _def FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'import_campaign';
  IF _def IS NULL THEN
    RAISE EXCEPTION 'import_campaign missing';
  END IF;
  IF position('n_rules' IN _def) > 0 THEN
    RETURN;
  END IF;

  IF position('  _first_state text;' IN _def) = 0
     OR position('    IF _dry_run THEN' IN _def) = 0
     OR position('''matches'', n_matches, ''trackers'', n_trackers' IN _def) = 0
     OR position('''matches'', k_matches, ''trackers'', k_trackers' IN _def) = 0 THEN
    RAISE EXCEPTION 'import_campaign anchors missing';
  END IF;

  _def := replace(_def, '  _first_state text;',
    '  _first_state text;' || E'\n' || '  n_rules integer := 0; k_rules integer := 0;');

  _rules_block :=
    '    -- HOUSE RULES' || E'\n' ||
    '    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> ''rules_entries'', ''[]''::jsonb)) LOOP' || E'\n' ||
    '      _title := NULLIF(btrim(COALESCE(_row ->> ''title'', '''')), '''');' || E'\n' ||
    '      IF _title IS NULL THEN' || E'\n' ||
    '        _warnings := _warnings || ''A house rule in the pack has no title and was skipped'';' || E'\n' ||
    '        CONTINUE;' || E'\n' ||
    '      END IF;' || E'\n' ||
    '      IF EXISTS (SELECT 1 FROM public.rules_entries WHERE event_id = _event_id AND title = _title) THEN' || E'\n' ||
    '        k_rules := k_rules + 1;' || E'\n' ||
    '        CONTINUE;' || E'\n' ||
    '      END IF;' || E'\n' ||
    '      _faction_id := NULL;' || E'\n' ||
    '      IF NULLIF(_row ->> ''faction'', '''') IS NOT NULL THEN' || E'\n' ||
    '        SELECT id INTO _faction_id FROM public.factions' || E'\n' ||
    '        WHERE event_id = _event_id AND name = _row ->> ''faction'' LIMIT 1;' || E'\n' ||
    '        IF _faction_id IS NULL THEN' || E'\n' ||
    '          _warnings := _warnings || format(''Faction %L not found for house rule %L'', _row ->> ''faction'', _title);' || E'\n' ||
    '        END IF;' || E'\n' ||
    '      END IF;' || E'\n' ||
    '      _ref_id := NULL;' || E'\n' ||
    '      IF NULLIF(_row ->> ''media_ref'', '''') IS NOT NULL THEN' || E'\n' ||
    '        SELECT id INTO _ref_id FROM public.media' || E'\n' ||
    '        WHERE event_id = _event_id AND ref = _row ->> ''media_ref'' LIMIT 1;' || E'\n' ||
    '        IF _ref_id IS NULL THEN' || E'\n' ||
    '          _warnings := _warnings || format(''Media %L not found for house rule %L'', _row ->> ''media_ref'', _title);' || E'\n' ||
    '        END IF;' || E'\n' ||
    '      END IF;' || E'\n' ||
    '      INSERT INTO public.rules_entries' || E'\n' ||
    '        (event_id, category, title, summary, body, stat_block, media_id, visibility,' || E'\n' ||
    '         faction_id, available_from_turn, enabled, pinned, sort_order)' || E'\n' ||
    '      VALUES (' || E'\n' ||
    '        _event_id,' || E'\n' ||
    '        CASE WHEN COALESCE(_row ->> ''category'', ''general'') IN (''terrain'',''weapon'',''unit'',''npc'',''mission'',''general'')' || E'\n' ||
    '             THEN _row ->> ''category'' ELSE ''general'' END,' || E'\n' ||
    '        _title, NULLIF(_row ->> ''summary'', ''''), COALESCE(NULLIF(_row ->> ''body'', ''''), ''''),' || E'\n' ||
    '        CASE WHEN jsonb_typeof(_row -> ''stat_block'') = ''array'' THEN _row -> ''stat_block'' ELSE NULL END,' || E'\n' ||
    '        _ref_id,' || E'\n' ||
    '        CASE WHEN COALESCE(_row ->> ''visibility'', ''public'') IN (''public'',''faction'',''staff'')' || E'\n' ||
    '             THEN _row ->> ''visibility'' ELSE ''public'' END,' || E'\n' ||
    '        _faction_id, NULLIF(_row ->> ''available_from_turn'', '''')::int,' || E'\n' ||
    '        COALESCE((_row ->> ''enabled'')::boolean, true),' || E'\n' ||
    '        COALESCE((_row ->> ''pinned'')::boolean, false),' || E'\n' ||
    '        COALESCE((_row ->> ''sort_order'')::int, 0));' || E'\n' ||
    '      n_rules := n_rules + 1;' || E'\n' ||
    '    END LOOP;' || E'\n' || E'\n' ||
    '    IF _dry_run THEN';

  _def := replace(_def, '    IF _dry_run THEN', _rules_block);
  _def := replace(_def, '''matches'', n_matches, ''trackers'', n_trackers',
                        '''matches'', n_matches, ''trackers'', n_trackers, ''rules_entries'', n_rules');
  _def := replace(_def, '''matches'', k_matches, ''trackers'', k_trackers',
                        '''matches'', k_matches, ''trackers'', k_trackers, ''rules_entries'', k_rules');
  EXECUTE _def;
END
$patch$;

-- CLONE -------------------------------------------------------------------
DO $patch$
DECLARE
  _def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _def FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'clone_event';
  IF _def IS NULL THEN
    RAISE EXCEPTION 'clone_event missing';
  END IF;
  IF position('_do_rules' IN _def) > 0 THEN
    RETURN;
  END IF;
  IF position('  _first_state text;' IN _def) = 0 OR position('  RETURN _new_id;' IN _def) = 0 THEN
    RAISE EXCEPTION 'clone_event anchors missing';
  END IF;

  _def := replace(_def, '  _first_state text;',
    '  _first_state text;' || E'\n' ||
    '  _do_rules boolean := COALESCE((_opts ->> ''rules'')::boolean, true);');

  _def := replace(_def, '  RETURN _new_id;',
    '  IF _do_rules THEN' || E'\n' ||
    '    INSERT INTO public.rules_entries' || E'\n' ||
    '      (event_id, category, title, summary, body, stat_block, media_id, visibility,' || E'\n' ||
    '       faction_id, available_from_turn, enabled, pinned, sort_order)' || E'\n' ||
    '    SELECT _new_id, r.category, r.title, r.summary, r.body, r.stat_block,' || E'\n' ||
    '           (SELECT new_id FROM _clone_media_map WHERE old_id = r.media_id),' || E'\n' ||
    '           r.visibility,' || E'\n' ||
    '           (SELECT nf.id FROM public.factions nf' || E'\n' ||
    '              JOIN public.factions sf ON sf.id = r.faction_id AND sf.name = nf.name' || E'\n' ||
    '             WHERE nf.event_id = _new_id LIMIT 1),' || E'\n' ||
    '           r.available_from_turn, r.enabled, r.pinned, r.sort_order' || E'\n' ||
    '    FROM public.rules_entries r WHERE r.event_id = _source_id;' || E'\n' ||
    '  END IF;' || E'\n' || E'\n' ||
    '  RETURN _new_id;');

  EXECUTE _def;
END
$patch$;