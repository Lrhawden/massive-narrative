-- Victory conditions and game conclusion (additive).

CREATE TABLE IF NOT EXISTS public.victory_conditions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  tier text NOT NULL CHECK (tier IN ('major','minor','draw')),
  winner_faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  flavour text,
  check_from_turn integer,
  post_ids uuid[] NOT NULL DEFAULT '{}',
  post_delay_seconds integer NOT NULL DEFAULT 20,
  auto_check jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS victory_conditions_event_idx
  ON public.victory_conditions (event_id, sort_order);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.victory_conditions TO authenticated;
GRANT ALL ON public.victory_conditions TO service_role;

ALTER TABLE public.victory_conditions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage victory conditions" ON public.victory_conditions;
CREATE POLICY "Staff manage victory conditions" ON public.victory_conditions
  FOR ALL TO authenticated
  USING (public.is_event_staff(event_id))
  WITH CHECK (public.is_event_staff(event_id));

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS final_turn integer;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS outcome_condition_id uuid
  REFERENCES public.victory_conditions(id) ON DELETE SET NULL;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS outcome_turn integer;
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS outcome_declared_at timestamptz;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS visible_from timestamptz;

DROP POLICY IF EXISTS "Players read declared outcome" ON public.victory_conditions;
CREATE POLICY "Players read declared outcome" ON public.victory_conditions
  FOR SELECT TO authenticated
  USING (
    event_id = public.my_player_event_id()
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = victory_conditions.event_id
        AND e.outcome_condition_id = victory_conditions.id
    )
  );

-- Call the final turn.
CREATE OR REPLACE FUNCTION public.call_final_turn(_event_id uuid, _post_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _turn integer;
  _oc uuid;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;
  SELECT current_turn, outcome_condition_id INTO _turn, _oc
    FROM public.events WHERE id = _event_id;
  IF _turn IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;
  IF _oc IS NOT NULL THEN
    RAISE EXCEPTION 'This game has concluded';
  END IF;

  UPDATE public.events SET final_turn = _turn WHERE id = _event_id;

  IF _post_id IS NOT NULL THEN
    UPDATE public.posts
       SET status = 'sent', sent_at = now(), visible_from = NULL
     WHERE id = _post_id AND event_id = _event_id;
  END IF;

  RETURN jsonb_build_object('final_turn', _turn, 'post_id', _post_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.cancel_final_turn(_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _oc uuid;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;
  SELECT outcome_condition_id INTO _oc FROM public.events WHERE id = _event_id;
  IF _oc IS NOT NULL THEN
    RAISE EXCEPTION 'This game has concluded — rescind the outcome first';
  END IF;
  UPDATE public.events SET final_turn = NULL WHERE id = _event_id;
  RETURN jsonb_build_object('final_turn', NULL);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.declare_outcome(_event_id uuid, _condition_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _cond public.victory_conditions;
  _turn integer;
  _oc uuid;
  _pid uuid;
  _title text;
  _i integer := 0;
  _fired jsonb := '[]'::jsonb;
  _delay integer;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  SELECT * INTO _cond FROM public.victory_conditions
   WHERE id = _condition_id AND event_id = _event_id;
  IF _cond.id IS NULL THEN
    RAISE EXCEPTION 'Victory condition not found for this event';
  END IF;

  SELECT current_turn, outcome_condition_id INTO _turn, _oc
    FROM public.events WHERE id = _event_id;
  IF _oc IS NOT NULL THEN
    RAISE EXCEPTION 'This game has concluded';
  END IF;

  _delay := GREATEST(COALESCE(_cond.post_delay_seconds, 20), 0);

  UPDATE public.events
     SET outcome_condition_id = _condition_id,
         outcome_turn = _turn,
         outcome_declared_at = now(),
         status = 'complete'
   WHERE id = _event_id;

  FOREACH _pid IN ARRAY COALESCE(_cond.post_ids, '{}'::uuid[]) LOOP
    _title := NULL;
    UPDATE public.posts
       SET status = 'sent',
           sent_at = now(),
           visible_from = now() + make_interval(secs => _i * _delay),
           archived_at = NULL,
           deleted_at = NULL
     WHERE id = _pid AND event_id = _event_id
    RETURNING title INTO _title;

    IF _title IS NOT NULL THEN
      _fired := _fired || jsonb_build_object(
        'id', _pid, 'title', _title, 'delay_seconds', _i * _delay);
      _i := _i + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'condition_id', _condition_id,
    'name', _cond.name,
    'tier', _cond.tier,
    'turn', _turn,
    'fired', _fired,
    'early', (_cond.check_from_turn IS NOT NULL AND _turn < _cond.check_from_turn)
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.rescind_outcome(_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _cid uuid;
  _post_ids uuid[];
  _restored uuid[];
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  SELECT outcome_condition_id INTO _cid FROM public.events WHERE id = _event_id;
  IF _cid IS NULL THEN
    RAISE EXCEPTION 'No outcome has been declared';
  END IF;

  SELECT COALESCE(post_ids, '{}'::uuid[]) INTO _post_ids
    FROM public.victory_conditions WHERE id = _cid;

  WITH back AS (
    UPDATE public.posts
       SET status = 'draft', sent_at = NULL, visible_from = NULL
     WHERE event_id = _event_id AND id = ANY(COALESCE(_post_ids, '{}'::uuid[]))
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _restored FROM back;

  DELETE FROM public.post_reads WHERE post_id = ANY(COALESCE(_restored, '{}'::uuid[]));

  UPDATE public.events
     SET outcome_condition_id = NULL,
         outcome_turn = NULL,
         outcome_declared_at = NULL,
         status = 'narrative'
   WHERE id = _event_id;

  RETURN jsonb_build_object('restored', to_jsonb(_restored));
END;
$fn$;

REVOKE ALL ON FUNCTION public.call_final_turn(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_final_turn(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.declare_outcome(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rescind_outcome(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.call_final_turn(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_final_turn(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.declare_outcome(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rescind_outcome(uuid) TO authenticated;

-- Turn engine guards.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'advance_turn';

  IF position('This game has concluded' in _src) = 0 THEN
    _src := replace(_src,
'  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  UPDATE public.events SET current_turn = current_turn + 1',
'  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.events WHERE id = _event_id AND outcome_condition_id IS NOT NULL) THEN
    RAISE EXCEPTION ''This game has concluded'';
  END IF;

  IF EXISTS (SELECT 1 FROM public.events
              WHERE id = _event_id AND final_turn IS NOT NULL AND current_turn >= final_turn) THEN
    RAISE EXCEPTION ''Final turn reached — declare an outcome'';
  END IF;

  UPDATE public.events SET current_turn = current_turn + 1');
    EXECUTE _src;
  END IF;
END
$patch$;

-- Display feed: hide not-yet-visible dispatches, carry the outcome.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'display_feed';

  IF position('outcome_condition_id' in _src) = 0 THEN
    _src := replace(_src,
'     WHERE p.event_id = _event.id AND p.status = ''sent'' AND p.target_type = ''all''',
'     WHERE p.event_id = _event.id AND p.status = ''sent'' AND p.target_type = ''all''
       AND (p.visible_from IS NULL OR p.visible_from <= now())');

    _src := replace(_src,
'    ''event'', jsonb_build_object(
      ''id'', _event.id, ''name'', _event.name,
      ''current_turn'', _event.current_turn, ''status'', _event.status),',
'    ''event'', jsonb_build_object(
      ''id'', _event.id, ''name'', _event.name,
      ''current_turn'', _event.current_turn, ''status'', _event.status,
      ''final_turn'', _event.final_turn,
      ''outcome'', CASE WHEN _event.outcome_condition_id IS NULL THEN NULL ELSE (
        SELECT jsonb_build_object(
          ''id'', vc.id, ''name'', vc.name, ''tier'', vc.tier, ''flavour'', vc.flavour,
          ''faction'', vf.name, ''faction_colour'', vf.colour,
          ''turn'', _event.outcome_turn, ''declared_at'', _event.outcome_declared_at)
          FROM public.victory_conditions vc
          LEFT JOIN public.factions vf ON vf.id = vc.winner_faction_id
         WHERE vc.id = _event.outcome_condition_id) END),');
    EXECUTE _src;
  END IF;
END
$patch$;

-- Clone conditions with the rest of the library.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'clone_event';

  IF position('_do_victory' in _src) = 0 THEN
    _src := replace(_src,
'  _do_rules boolean := COALESCE((_opts ->> ''rules'')::boolean, true);',
'  _do_rules boolean := COALESCE((_opts ->> ''rules'')::boolean, true);
  _do_victory boolean := COALESCE((_opts ->> ''victory'')::boolean, true);');

    _src := replace(_src,
'  RETURN _new_id;',
'  IF _do_victory THEN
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
        ), ''{}''::uuid[]),
        _row.post_delay_seconds, _row.auto_check, _row.sort_order, _row.enabled);
    END LOOP;
  END IF;

  RETURN _new_id;');
    EXECUTE _src;
  END IF;
END
$patch$;

-- Campaign pack export.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'export_campaign';

  IF position('victory_conditions' in _src) = 0 THEN
    _src := replace(_src,
'    ''scoring_caps'', (SELECT jsonb_build_object(',
'    ''victory_conditions'', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        ''name'', vc.name, ''tier'', vc.tier,
        ''winner_faction'', (SELECT wf.name FROM public.factions wf WHERE wf.id = vc.winner_faction_id),
        ''flavour'', vc.flavour, ''check_from_turn'', vc.check_from_turn,
        ''post_delay_seconds'', vc.post_delay_seconds, ''auto_check'', vc.auto_check,
        ''sort_order'', vc.sort_order, ''enabled'', vc.enabled,
        ''post_titles'', COALESCE((SELECT jsonb_agg(vp.title ORDER BY u.idx)
            FROM unnest(vc.post_ids) WITH ORDINALITY AS u(pid, idx)
            JOIN public.posts vp ON vp.id = u.pid), ''[]''::jsonb))
        ORDER BY vc.sort_order, vc.name)
      FROM public.victory_conditions vc WHERE vc.event_id = _event_id), ''[]''::jsonb),
    ''scoring_caps'', (SELECT jsonb_build_object(');
    EXECUTE _src;
  END IF;
END
$patch$;

-- Campaign pack import.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'import_campaign';

  IF position('n_victory' in _src) = 0 THEN
    _src := replace(_src,
'  n_rules integer := 0; k_rules integer := 0;',
'  n_rules integer := 0; k_rules integer := 0;
  n_victory integer := 0; k_victory integer := 0;
  _vc_post_ids uuid[];
  _vc_pid uuid;');

    _src := replace(_src,
'    IF _dry_run THEN',
'    -- VICTORY CONDITIONS
    FOR _row IN SELECT * FROM jsonb_array_elements(COALESCE(_payload -> ''victory_conditions'', ''[]''::jsonb)) LOOP
      _name := NULLIF(btrim(COALESCE(_row ->> ''name'', '''')), '''');
      IF _name IS NULL THEN
        _warnings := _warnings || ''A victory condition in the pack has no name and was skipped'';
        CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.victory_conditions WHERE event_id = _event_id AND name = _name) THEN
        k_victory := k_victory + 1;
        CONTINUE;
      END IF;
      _faction_id := NULL;
      IF NULLIF(_row ->> ''winner_faction'', '''') IS NOT NULL THEN
        SELECT id INTO _faction_id FROM public.factions
        WHERE event_id = _event_id AND name = _row ->> ''winner_faction'' LIMIT 1;
        IF _faction_id IS NULL THEN
          _warnings := _warnings || format(''Faction %L not found for victory condition %L'', _row ->> ''winner_faction'', _name);
        END IF;
      END IF;
      _vc_post_ids := ''{}''::uuid[];
      FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_row -> ''post_titles'', ''[]''::jsonb)) LOOP
        _vc_pid := NULL;
        SELECT id INTO _vc_pid FROM public.posts
        WHERE event_id = _event_id AND title = (_item #>> ''{}'') LIMIT 1;
        IF _vc_pid IS NULL THEN
          _warnings := _warnings || format(''Dispatch %L not found for victory condition %L'', _item #>> ''{}'', _name);
          CONTINUE;
        END IF;
        _vc_post_ids := _vc_post_ids || _vc_pid;
      END LOOP;
      INSERT INTO public.victory_conditions
        (event_id, name, tier, winner_faction_id, flavour, check_from_turn,
         post_ids, post_delay_seconds, auto_check, sort_order, enabled)
      VALUES (
        _event_id, _name,
        CASE WHEN COALESCE(_row ->> ''tier'', ''major'') IN (''major'',''minor'',''draw'')
             THEN _row ->> ''tier'' ELSE ''major'' END,
        _faction_id, NULLIF(_row ->> ''flavour'', ''''),
        NULLIF(_row ->> ''check_from_turn'', '''')::int,
        _vc_post_ids,
        COALESCE(NULLIF(_row ->> ''post_delay_seconds'', '''')::int, 20),
        CASE WHEN jsonb_typeof(_row -> ''auto_check'') = ''object'' THEN _row -> ''auto_check'' ELSE NULL END,
        COALESCE((_row ->> ''sort_order'')::int, 0),
        COALESCE((_row ->> ''enabled'')::boolean, true));
      n_victory := n_victory + 1;
    END LOOP;

    IF _dry_run THEN');

    _src := replace(_src,
'''rules_entries'', n_rules',
'''rules_entries'', n_rules, ''victory_conditions'', n_victory');
    _src := replace(_src,
'''rules_entries'', k_rules',
'''rules_entries'', k_rules, ''victory_conditions'', k_victory');
    EXECUTE _src;
  END IF;
END
$patch$;