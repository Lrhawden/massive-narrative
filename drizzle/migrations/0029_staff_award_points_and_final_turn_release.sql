ALTER TABLE public.events ADD COLUMN IF NOT EXISTS released_on_declare uuid[];

CREATE OR REPLACE FUNCTION public.staff_award_points(
  _event_id uuid,
  _player_id uuid,
  _faction_id uuid,
  _points integer,
  _reason text,
  _visibility text,
  _bypass boolean DEFAULT false,
  _release boolean DEFAULT true,
  _source_match_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _turn integer;
BEGIN
  IF NOT (public.is_event_staff(_event_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  SELECT current_turn INTO _turn FROM public.events WHERE id = _event_id;
  IF _turn IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  RETURN public.apply_score_caps(
    _event_id, _player_id, _faction_id, _points, _turn, _reason, _visibility,
    false, _bypass, _release, _source_match_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.staff_award_points(uuid, uuid, uuid, integer, text, text, boolean, boolean, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.staff_award_points(uuid, uuid, uuid, integer, text, text, boolean, boolean, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.staff_award_points(uuid, uuid, uuid, integer, text, text, boolean, boolean, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.declare_outcome(_event_id uuid, _condition_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _cond public.victory_conditions;
  _turn integer;
  _oc uuid;
  _pid uuid;
  _title text;
  _i integer := 0;
  _fired jsonb := '[]'::jsonb;
  _delay integer;
  _released uuid[];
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

  WITH rel AS (
    UPDATE public.score_events
       SET released_on_turn = _turn
     WHERE event_id = _event_id AND released_on_turn IS NULL
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO _released FROM rel;

  _delay := GREATEST(COALESCE(_cond.post_delay_seconds, 20), 0);

  UPDATE public.events
     SET outcome_condition_id = _condition_id,
         outcome_turn = _turn,
         outcome_declared_at = now(),
         released_on_declare = _released,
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
    'released', to_jsonb(COALESCE(_released, '{}'::uuid[])),
    'released_count', COALESCE(array_length(_released, 1), 0),
    'early', (_cond.check_from_turn IS NOT NULL AND _turn < _cond.check_from_turn)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.rescind_outcome(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _cid uuid;
  _post_ids uuid[];
  _restored uuid[];
  _released uuid[];
  _banked uuid[];
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  SELECT outcome_condition_id, COALESCE(released_on_declare, '{}'::uuid[])
    INTO _cid, _released
    FROM public.events WHERE id = _event_id;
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

  WITH unrel AS (
    UPDATE public.score_events
       SET released_on_turn = NULL
     WHERE event_id = _event_id AND id = ANY(COALESCE(_released, '{}'::uuid[]))
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}'::uuid[]) INTO _banked FROM unrel;

  UPDATE public.events
     SET outcome_condition_id = NULL,
         outcome_turn = NULL,
         outcome_declared_at = NULL,
         released_on_declare = NULL,
         status = 'narrative'
   WHERE id = _event_id;

  RETURN jsonb_build_object(
    'restored', to_jsonb(_restored),
    'rebanked', to_jsonb(COALESCE(_banked, '{}'::uuid[]))
  );
END;
$function$;