-- Togglable, editable, blocking points caps. Additive only.

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS player_cap_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS player_cap integer,
  ADD COLUMN IF NOT EXISTS player_turn_cap_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS player_turn_cap integer,
  ADD COLUMN IF NOT EXISTS player_share_cap_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS player_share_cap numeric,
  ADD COLUMN IF NOT EXISTS faction_cap_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS faction_cap integer;

ALTER TABLE public.players ADD COLUMN IF NOT EXISTS cap_override integer;

ALTER TABLE public.score_events
  ADD COLUMN IF NOT EXISTS requested_points integer,
  ADD COLUMN IF NOT EXISTS cap_applied text,
  ADD COLUMN IF NOT EXISTS awarded_on_turn integer;

ALTER TABLE public.objective_claims
  ADD COLUMN IF NOT EXISTS points_awarded integer,
  ADD COLUMN IF NOT EXISTS points_refused integer,
  ADD COLUMN IF NOT EXISTS cap_applied text;

-- Shared headroom maths, no authorisation of its own.
CREATE OR REPLACE FUNCTION public.score_headroom_calc(
  _event_id uuid, _player_id uuid, _faction_id uuid, _turn integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _ev record;
  _override integer;
  _player_cap integer;
  _player_total integer := 0;
  _turn_total integer := 0;
  _faction_total integer := 0;
  _player_remaining integer;
  _turn_remaining integer;
  _share_remaining integer;
  _faction_remaining integer;
  _share_pct numeric;
  _cap numeric;
  _binding text;
  _tightest integer;
BEGIN
  SELECT * INTO _ev FROM public.events WHERE id = _event_id;
  IF _ev.id IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF _player_id IS NOT NULL THEN
    SELECT cap_override, COALESCE(_faction_id, faction_id)
      INTO _override, _faction_id
      FROM public.players WHERE id = _player_id;

    SELECT COALESCE(SUM(points), 0) INTO _player_total
      FROM public.score_events WHERE event_id = _event_id AND player_id = _player_id;

    SELECT COALESCE(SUM(points), 0) INTO _turn_total
      FROM public.score_events
     WHERE event_id = _event_id AND player_id = _player_id
       AND COALESCE(awarded_on_turn, released_on_turn) = _turn;
  END IF;

  IF _faction_id IS NOT NULL THEN
    SELECT COALESCE(SUM(points), 0) INTO _faction_total
      FROM public.score_events WHERE event_id = _event_id AND faction_id = _faction_id;
  END IF;

  -- per-player total cap
  IF _ev.player_cap_enabled AND _player_id IS NOT NULL THEN
    _player_cap := COALESCE(_override, _ev.player_cap);
    IF _player_cap IS NOT NULL THEN
      _player_remaining := GREATEST(0, _player_cap - _player_total);
    END IF;
  END IF;

  -- per-player per-turn cap
  IF _ev.player_turn_cap_enabled AND _player_id IS NOT NULL AND _ev.player_turn_cap IS NOT NULL THEN
    _turn_remaining := GREATEST(0, _ev.player_turn_cap - _turn_total);
  END IF;

  -- share of faction cap (percentage)
  IF _faction_total > 0 AND _player_id IS NOT NULL THEN
    _share_pct := round((_player_total::numeric / _faction_total::numeric) * 100, 1);
  END IF;
  IF _ev.player_share_cap_enabled AND _player_id IS NOT NULL AND _ev.player_share_cap IS NOT NULL THEN
    _cap := _ev.player_share_cap;
    IF _cap >= 100 THEN
      _share_remaining := NULL;
    ELSIF _cap <= 0 THEN
      _share_remaining := 0;
    ELSE
      _share_remaining := GREATEST(0, floor(
        ((_cap / 100.0) * _faction_total::numeric - _player_total::numeric)
        / (1 - (_cap / 100.0))
      ))::integer;
    END IF;
  END IF;

  -- faction total cap
  IF _ev.faction_cap_enabled AND _faction_id IS NOT NULL AND _ev.faction_cap IS NOT NULL THEN
    _faction_remaining := GREATEST(0, _ev.faction_cap - _faction_total);
  END IF;

  _tightest := LEAST(
    COALESCE(_player_remaining, 2147483647),
    COALESCE(_turn_remaining, 2147483647),
    COALESCE(_share_remaining, 2147483647),
    COALESCE(_faction_remaining, 2147483647)
  );
  IF _tightest = 2147483647 THEN
    _tightest := NULL;
  ELSIF _player_remaining IS NOT NULL AND _player_remaining = _tightest THEN
    _binding := 'player';
  ELSIF _turn_remaining IS NOT NULL AND _turn_remaining = _tightest THEN
    _binding := 'turn';
  ELSIF _share_remaining IS NOT NULL AND _share_remaining = _tightest THEN
    _binding := 'share';
  ELSIF _faction_remaining IS NOT NULL AND _faction_remaining = _tightest THEN
    _binding := 'faction';
  END IF;

  RETURN jsonb_build_object(
    'player_total', _player_total,
    'player_cap', CASE WHEN _ev.player_cap_enabled THEN COALESCE(_override, _ev.player_cap) END,
    'player_remaining', _player_remaining,
    'turn_total', _turn_total,
    'turn_cap', CASE WHEN _ev.player_turn_cap_enabled THEN _ev.player_turn_cap END,
    'turn_remaining', _turn_remaining,
    'share_pct', _share_pct,
    'share_cap', CASE WHEN _ev.player_share_cap_enabled THEN _ev.player_share_cap END,
    'share_remaining', _share_remaining,
    'faction_total', _faction_total,
    'faction_cap', CASE WHEN _ev.faction_cap_enabled THEN _ev.faction_cap END,
    'faction_remaining', _faction_remaining,
    'allowance', _tightest,
    'binding_limit', _binding
  );
END;
$$;

REVOKE ALL ON FUNCTION public.score_headroom_calc(uuid, uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.score_headroom_calc(uuid, uuid, uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.score_headroom(_event_id uuid, _player_id uuid, _turn integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT (public.is_event_staff(_event_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  RETURN public.score_headroom_calc(_event_id, _player_id, NULL, _turn);
END;
$$;

REVOKE ALL ON FUNCTION public.score_headroom(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.score_headroom(uuid, uuid, integer) TO authenticated, service_role;

-- A player's own headroom. Faction figures are withheld while sealed rows exist,
-- because remaining capacity would leak hidden scores.
CREATE OR REPLACE FUNCTION public.my_score_headroom()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _player_id uuid := public.my_player_id();
  _event_id uuid := public.my_player_event_id();
  _turn integer;
  _out jsonb;
BEGIN
  IF _player_id IS NULL OR _event_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _event_id;
  _out := public.score_headroom_calc(_event_id, _player_id, NULL, COALESCE(_turn, 0));

  IF EXISTS (SELECT 1 FROM public.score_events WHERE event_id = _event_id AND sealed) THEN
    _out := _out - 'faction_total' - 'faction_cap' - 'faction_remaining' - 'share_pct'
                 - 'share_cap' - 'share_remaining' - 'allowance' - 'binding_limit';
  END IF;

  RETURN _out;
END;
$$;

REVOKE ALL ON FUNCTION public.my_score_headroom() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_score_headroom() TO authenticated, service_role;

-- Single enforcement point for every scoring path.
CREATE OR REPLACE FUNCTION public.apply_score_caps(
  _event_id uuid,
  _player_id uuid,
  _faction_id uuid,
  _points integer,
  _turn integer,
  _reason text,
  _visibility text,
  _sealed boolean DEFAULT false,
  _bypass boolean DEFAULT false,
  _release boolean DEFAULT true,
  _source_match_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _head jsonb;
  _allowance integer;
  _written integer;
  _refused integer := 0;
  _cap_applied text;
  _score_id uuid;
  _final_reason text := NULLIF(btrim(COALESCE(_reason, '')), '');
  _binding text;
BEGIN
  IF NOT (public.is_event_staff(_event_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  IF _player_id IS NOT NULL AND _faction_id IS NULL THEN
    SELECT faction_id INTO _faction_id FROM public.players WHERE id = _player_id;
  END IF;

  _head := public.score_headroom_calc(_event_id, _player_id, _faction_id, _turn);
  _binding := _head ->> 'binding_limit';
  _allowance := NULLIF(_head ->> 'allowance', '')::integer;

  IF _bypass THEN
    _written := _points;
    _cap_applied := NULL;
    _final_reason := COALESCE(_final_reason, '') || ' [cap bypassed]';
    _final_reason := btrim(_final_reason);
  ELSIF _allowance IS NULL OR _allowance >= _points THEN
    _written := _points;
    _cap_applied := NULL;
  ELSIF _allowance > 0 THEN
    _written := _allowance;
    _refused := _points - _allowance;
    _cap_applied := 'partial';
  ELSE
    _written := 0;
    _refused := _points;
    _cap_applied := 'blocked';
  END IF;

  IF _written > 0 OR (_cap_applied IS NULL AND _written <> 0) THEN
    INSERT INTO public.score_events
      (event_id, faction_id, player_id, source_match_id, points, reason, visibility,
       released_on_turn, sealed, requested_points, cap_applied, awarded_on_turn)
    VALUES (_event_id, _faction_id, _player_id, _source_match_id, _written, _final_reason,
            COALESCE(_visibility, 'public'),
            CASE WHEN _release THEN _turn ELSE NULL END,
            COALESCE(_sealed, false),
            CASE WHEN _cap_applied = 'partial' THEN _points END,
            _cap_applied, _turn)
    RETURNING id INTO _score_id;
  END IF;

  RETURN jsonb_build_object(
    'written', _written,
    'refused', _refused,
    'binding_limit', CASE WHEN _cap_applied IS NULL THEN NULL ELSE _binding END,
    'cap_applied', _cap_applied,
    'score_event_id', _score_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_score_caps(uuid, uuid, uuid, integer, integer, text, text, boolean, boolean, boolean, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_score_caps(uuid, uuid, uuid, integer, integer, text, text, boolean, boolean, boolean, uuid) TO authenticated, service_role;

-- Claim approval now routes through the caps. A fully blocked claim is still approved.
CREATE OR REPLACE FUNCTION public.approve_objective_claim(_claim_id uuid, _points integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _claim record;
  _obj record;
  _faction_id uuid;
  _award integer;
  _turn integer;
  _res jsonb;
BEGIN
  SELECT * INTO _claim FROM public.objective_claims WHERE id = _claim_id FOR UPDATE;
  IF _claim.id IS NULL THEN
    RAISE EXCEPTION 'Claim not found';
  END IF;
  IF NOT (public.is_event_staff(_claim.event_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF _claim.status <> 'pending' THEN
    RAISE EXCEPTION 'That claim has already been reviewed';
  END IF;

  SELECT * INTO _obj FROM public.objectives WHERE id = _claim.objective_id;
  SELECT faction_id INTO _faction_id FROM public.players WHERE id = _claim.player_id;
  _award := COALESCE(_points, _obj.points, 0);
  SELECT current_turn INTO _turn FROM public.events WHERE id = _claim.event_id;

  _res := public.apply_score_caps(
    _claim.event_id, _claim.player_id, _faction_id, _award, COALESCE(_turn, 0),
    _obj.title, _obj.visibility, false, false, false, NULL
  );

  UPDATE public.objective_claims
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      score_event_id = NULLIF(_res ->> 'score_event_id', '')::uuid,
      points_awarded = (_res ->> 'written')::integer,
      points_refused = (_res ->> 'refused')::integer,
      cap_applied = _res ->> 'cap_applied'
  WHERE id = _claim_id;

  IF _obj.claim_limit IN ('once_per_faction','once_per_event') THEN
    UPDATE public.objectives SET status = 'achieved' WHERE id = _obj.id;
  END IF;

  RETURN jsonb_build_object(
    'claim_id', _claim_id,
    'score_event_id', _res ->> 'score_event_id',
    'points', (_res ->> 'written')::integer,
    'requested', _award,
    'refused', (_res ->> 'refused')::integer,
    'cap_applied', _res ->> 'cap_applied',
    'binding_limit', _res ->> 'binding_limit'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_objective_claim(uuid, integer) TO authenticated;

-- Caps travel with a cloned event.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.clone_event(uuid,text,jsonb)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'  RETURNING id INTO _new_id;

  INSERT INTO public.event_staff',
'  RETURNING id INTO _new_id;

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

  INSERT INTO public.event_staff');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'clone_event event insert block not found';
  END IF;
  EXECUTE d;
END $mig$;

-- Caps travel in the campaign pack.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.export_campaign(uuid)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'      FROM public.matches mt WHERE mt.event_id = _event_id), ''[]''::jsonb)
  ) INTO _out;',
'      FROM public.matches mt WHERE mt.event_id = _event_id), ''[]''::jsonb),
    ''scoring_caps'', (SELECT jsonb_build_object(
        ''player_cap_enabled'', e.player_cap_enabled,
        ''player_cap'', e.player_cap,
        ''player_turn_cap_enabled'', e.player_turn_cap_enabled,
        ''player_turn_cap'', e.player_turn_cap,
        ''player_share_cap_enabled'', e.player_share_cap_enabled,
        ''player_share_cap'', e.player_share_cap,
        ''faction_cap_enabled'', e.faction_cap_enabled,
        ''faction_cap'', e.faction_cap)
      FROM public.events e WHERE e.id = _event_id)
  ) INTO _out;');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'export_campaign tail not found';
  END IF;
  EXECUTE d;
END $mig$;

DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.import_campaign(uuid,jsonb,boolean)'::regprocedure);
  before_len := length(d);
  d := replace(d,
'  BEGIN
    -- FACTIONS',
'  BEGIN
    -- SCORING CAPS
    IF jsonb_typeof(_payload -> ''scoring_caps'') = ''object'' THEN
      UPDATE public.events SET
        player_cap_enabled = COALESCE((_payload -> ''scoring_caps'' ->> ''player_cap_enabled'')::boolean, player_cap_enabled),
        player_cap = COALESCE(NULLIF(_payload -> ''scoring_caps'' ->> ''player_cap'', '''')::integer, player_cap),
        player_turn_cap_enabled = COALESCE((_payload -> ''scoring_caps'' ->> ''player_turn_cap_enabled'')::boolean, player_turn_cap_enabled),
        player_turn_cap = COALESCE(NULLIF(_payload -> ''scoring_caps'' ->> ''player_turn_cap'', '''')::integer, player_turn_cap),
        player_share_cap_enabled = COALESCE((_payload -> ''scoring_caps'' ->> ''player_share_cap_enabled'')::boolean, player_share_cap_enabled),
        player_share_cap = COALESCE(NULLIF(_payload -> ''scoring_caps'' ->> ''player_share_cap'', '''')::numeric, player_share_cap),
        faction_cap_enabled = COALESCE((_payload -> ''scoring_caps'' ->> ''faction_cap_enabled'')::boolean, faction_cap_enabled),
        faction_cap = COALESCE(NULLIF(_payload -> ''scoring_caps'' ->> ''faction_cap'', '''')::integer, faction_cap)
      WHERE id = _event_id;
    END IF;

    -- FACTIONS');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'import_campaign factions block not found';
  END IF;
  EXECUTE d;
END $mig$;
