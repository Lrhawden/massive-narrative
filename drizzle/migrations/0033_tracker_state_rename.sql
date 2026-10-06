CREATE OR REPLACE FUNCTION public.save_tracker_states(_tracker_id uuid, _states jsonb, _renames jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t public.trackers;
  _turn integer;
  _old text;
  _new text;
  _moved integer := 0;
  _n integer;
  _orphan record;
BEGIN
  SELECT * INTO _t FROM public.trackers WHERE id = _tracker_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Tracker not found'; END IF;
  IF NOT public.is_event_staff(_t.event_id) THEN RAISE EXCEPTION 'Not authorised for this event'; END IF;
  IF jsonb_typeof(_states) <> 'array' OR jsonb_array_length(_states) = 0 THEN
    RAISE EXCEPTION 'Keep at least one state.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_states) s
             WHERE (s->>'key') IS NULL OR (s->>'key') !~ '^[a-z0-9]+(_[a-z0-9]+)*$') THEN
    RAISE EXCEPTION 'State keys must be lowercase slugs.';
  END IF;
  IF (SELECT count(DISTINCT s->>'key') FROM jsonb_array_elements(_states) s) <> jsonb_array_length(_states) THEN
    RAISE EXCEPTION 'Two states share the same key.';
  END IF;

  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;

  -- Stage renames through temp keys so swaps (a->b, b->a) cannot collide.
  CREATE TEMP TABLE IF NOT EXISTS _tsr_moves (item_id uuid, from_value text, to_value text) ON COMMIT DROP;
  DELETE FROM _tsr_moves;
  FOR _old, _new IN SELECT key, value FROM jsonb_each_text(COALESCE(_renames, '{}'::jsonb)) LOOP
    IF _old IS DISTINCT FROM _new THEN
      INSERT INTO _tsr_moves SELECT id, state, _new FROM public.tracker_items
       WHERE tracker_id = _tracker_id AND state = _old;
    END IF;
  END LOOP;
  UPDATE public.tracker_items i SET state = m.to_value FROM _tsr_moves m WHERE i.id = m.item_id;
  GET DIAGNOSTICS _moved = ROW_COUNT;

  FOR _orphan IN
    SELECT state, count(*) AS n FROM public.tracker_items
     WHERE tracker_id = _tracker_id
       AND state NOT IN (SELECT s->>'key' FROM jsonb_array_elements(_states) s)
     GROUP BY state ORDER BY state LIMIT 1
  LOOP
    RAISE EXCEPTION '% items are in ''%''. Move them first or rename this state instead.', _orphan.n, _orphan.state;
  END LOOP;

  UPDATE public.trackers
     SET states = _states,
         points_state = CASE WHEN points_state IS NOT NULL AND _renames ? points_state
                             THEN _renames->>points_state ELSE points_state END
   WHERE id = _tracker_id;

  INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, faction_id, changed_by, reason)
  SELECT _t.event_id, _tracker_id, m.item_id, COALESCE(_turn, 0), m.from_value, m.to_value, i.held_by, auth.uid(),
         'State renamed ''' || m.from_value || ''' → ''' || m.to_value || ''''
    FROM _tsr_moves m JOIN public.tracker_items i ON i.id = m.item_id;

  RETURN jsonb_build_object('moved', _moved);
END;
$$;

CREATE OR REPLACE FUNCTION public.remap_tracker_items(_tracker_id uuid, _from text[], _to text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t public.trackers;
  _turn integer;
  _n integer;
BEGIN
  SELECT * INTO _t FROM public.trackers WHERE id = _tracker_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Tracker not found'; END IF;
  IF NOT public.is_event_staff(_t.event_id) THEN RAISE EXCEPTION 'Not authorised for this event'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(_t.states,'[]'::jsonb)) s WHERE s->>'key' = _to) THEN
    RAISE EXCEPTION 'That is not one of this tracker''s states';
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;

  INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, faction_id, changed_by, reason)
  SELECT _t.event_id, _tracker_id, id, COALESCE(_turn, 0), state, _to, held_by, auth.uid(), 'Remapped from missing state'
    FROM public.tracker_items
   WHERE tracker_id = _tracker_id AND state = ANY(_from)
     AND state NOT IN (SELECT s->>'key' FROM jsonb_array_elements(COALESCE(_t.states,'[]'::jsonb)) s);

  UPDATE public.tracker_items SET state = _to
   WHERE tracker_id = _tracker_id AND state = ANY(_from)
     AND state NOT IN (SELECT s->>'key' FROM jsonb_array_elements(COALESCE(_t.states,'[]'::jsonb)) s);
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tracker_states(uuid, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remap_tracker_items(uuid, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_tracker_states(uuid, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remap_tracker_items(uuid, text[], text) TO authenticated;