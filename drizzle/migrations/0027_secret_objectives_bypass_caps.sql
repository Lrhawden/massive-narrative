CREATE OR REPLACE FUNCTION public.approve_objective_claim(_claim_id uuid, _points integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _claim record;
  _obj record;
  _faction_id uuid;
  _award integer;
  _turn integer;
  _bypass boolean;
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

  -- Secret missions pay in full: bypass the turn cap and faction ceiling.
  _bypass := (_obj.visibility = 'player');

  _res := public.apply_score_caps(
    _claim.event_id, _claim.player_id, _faction_id, _award, COALESCE(_turn, 0),
    _obj.title, _obj.visibility, false, _bypass, false, NULL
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
$function$;