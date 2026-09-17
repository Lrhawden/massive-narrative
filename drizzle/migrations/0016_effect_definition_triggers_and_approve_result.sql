ALTER TABLE public.effect_definitions
  ADD COLUMN IF NOT EXISTS trigger_system_id uuid REFERENCES public.game_systems(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS trigger_outcome text,
  ADD COLUMN IF NOT EXISTS trigger_match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS effect_definitions_trigger_idx
  ON public.effect_definitions (event_id, trigger_outcome);

CREATE OR REPLACE FUNCTION public.approve_result(_result_id uuid, _notes text, _effects jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _match_id uuid;
  _event_id uuid;
  _effect jsonb;
  _created int := 0;
BEGIN
  SELECT r.match_id, m.event_id INTO _match_id, _event_id
  FROM public.results r
  JOIN public.matches m ON m.id = r.match_id
  WHERE r.id = _result_id;

  IF _match_id IS NULL THEN
    RAISE EXCEPTION 'Result not found';
  END IF;

  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Only event staff can approve results';
  END IF;

  UPDATE public.results
     SET notes = NULLIF(btrim(coalesce(_notes, '')), ''),
         status = 'approved',
         approved_by = auth.uid(),
         approved_at = now()
   WHERE id = _result_id;

  UPDATE public.matches SET status = 'approved' WHERE id = _match_id;

  IF _effects IS NOT NULL AND jsonb_typeof(_effects) = 'array' THEN
    FOR _effect IN SELECT * FROM jsonb_array_elements(_effects)
    LOOP
      IF btrim(coalesce(_effect->>'title', '')) = '' THEN
        CONTINUE;
      END IF;

      INSERT INTO public.effects (
        event_id, source_match_id, source_definition_id, created_by,
        title, body, category, target_type,
        target_faction_id, target_player_id,
        starts_on_turn, duration_turns, status, visibility
      ) VALUES (
        _event_id,
        _match_id,
        NULLIF(_effect->>'source_definition_id', '')::uuid,
        auth.uid(),
        btrim(_effect->>'title'),
        NULLIF(btrim(coalesce(_effect->>'body', '')), ''),
        coalesce(NULLIF(_effect->>'category', ''), 'narrative'),
        coalesce(NULLIF(_effect->>'target_type', ''), 'all'),
        NULLIF(_effect->>'target_faction_id', '')::uuid,
        NULLIF(_effect->>'target_player_id', '')::uuid,
        coalesce((NULLIF(_effect->>'starts_on_turn', ''))::int, 1),
        (NULLIF(_effect->>'duration_turns', ''))::int,
        'pending',
        coalesce(NULLIF(_effect->>'visibility', ''), 'public')
      );
      _created := _created + 1;
    END LOOP;
  END IF;

  RETURN jsonb_build_object('ok', true, 'match_id', _match_id, 'effects_created', _created);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_result(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_result(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_result(uuid, text, jsonb) TO service_role;
