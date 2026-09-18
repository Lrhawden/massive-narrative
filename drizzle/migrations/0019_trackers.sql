CREATE TABLE public.trackers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('counter','item_set')),
  scope text NOT NULL DEFAULT 'faction' CHECK (scope IN ('faction','global')),
  target integer,
  states jsonb,
  points_per_unit integer,
  points_state text,
  visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','faction','staff')),
  show_on_display boolean NOT NULL DEFAULT true,
  show_to_players boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tracker_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracker_id uuid NOT NULL REFERENCES public.trackers(id) ON DELETE CASCADE,
  faction_id uuid REFERENCES public.factions(id) ON DELETE CASCADE,
  value integer NOT NULL DEFAULT 0,
  UNIQUE (tracker_id, faction_id)
);

CREATE TABLE public.tracker_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracker_id uuid NOT NULL REFERENCES public.trackers(id) ON DELETE CASCADE,
  label text NOT NULL,
  detail text,
  state text NOT NULL,
  held_by uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  hidden boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE public.tracker_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  tracker_id uuid NOT NULL REFERENCES public.trackers(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.tracker_items(id) ON DELETE CASCADE,
  turn integer NOT NULL,
  from_value text,
  to_value text,
  faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  changed_by uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tracker_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  tracker_id uuid NOT NULL REFERENCES public.trackers(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.tracker_items(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  requested_value text,
  note text,
  turn integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX trackers_event_idx ON public.trackers (event_id, sort_order);
CREATE INDEX tracker_items_tracker_idx ON public.tracker_items (tracker_id, sort_order);
CREATE INDEX tracker_log_event_turn_idx ON public.tracker_log (event_id, turn);
CREATE INDEX tracker_requests_event_idx ON public.tracker_requests (event_id, status);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.trackers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tracker_values TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tracker_items TO authenticated;
GRANT SELECT, INSERT ON public.tracker_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tracker_requests TO authenticated;
GRANT ALL ON public.trackers TO service_role;
GRANT ALL ON public.tracker_values TO service_role;
GRANT ALL ON public.tracker_items TO service_role;
GRANT ALL ON public.tracker_log TO service_role;
GRANT ALL ON public.tracker_requests TO service_role;

ALTER TABLE public.trackers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trackers staff" ON public.trackers FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "tracker values staff" ON public.tracker_values FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.trackers t WHERE t.id = tracker_id AND public.is_event_staff(t.event_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.trackers t WHERE t.id = tracker_id AND public.is_event_staff(t.event_id)));

CREATE POLICY "tracker items staff" ON public.tracker_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.trackers t WHERE t.id = tracker_id AND public.is_event_staff(t.event_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.trackers t WHERE t.id = tracker_id AND public.is_event_staff(t.event_id)));

CREATE POLICY "tracker log staff read" ON public.tracker_log FOR SELECT TO authenticated
  USING (public.is_event_staff(event_id));

CREATE POLICY "tracker requests staff" ON public.tracker_requests FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "tracker requests own read" ON public.tracker_requests FOR SELECT TO authenticated
  USING (player_id = public.my_player_id());

CREATE OR REPLACE FUNCTION public.tracker_visible_to_me(_tracker_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trackers t
    WHERE t.id = _tracker_id
      AND t.enabled
      AND t.show_to_players
      AND t.visibility IN ('public','faction')
      AND t.event_id = public.my_player_event_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.player_trackers()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(row ORDER BY sort_order, name), '[]'::jsonb)
  FROM (
    SELECT t.sort_order, t.name, jsonb_build_object(
      'id', t.id, 'name', t.name, 'kind', t.kind, 'scope', t.scope,
      'target', t.target, 'states', t.states,
      'points_per_unit', t.points_per_unit, 'points_state', t.points_state,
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
                 'detail', CASE WHEN i.hidden THEN NULL ELSE i.detail END,
                 'state', CASE WHEN i.hidden THEN NULL ELSE i.state END,
                 'held_by', CASE WHEN i.hidden THEN NULL ELSE i.held_by END,
                 'held_by_name', CASE WHEN i.hidden THEN NULL ELSE
                   (SELECT hf.name FROM public.factions hf WHERE hf.id = i.held_by) END,
                 'sort_order', i.sort_order) ORDER BY i.sort_order, i.label)
        FROM public.tracker_items i WHERE i.tracker_id = t.id
      ), '[]'::jsonb)
    ) AS row
    FROM public.trackers t
    WHERE t.event_id = public.my_player_event_id()
      AND t.enabled AND t.show_to_players
      AND t.visibility IN ('public','faction')
  ) s;
$$;

CREATE OR REPLACE FUNCTION public.tracker_award(_tracker public.trackers, _faction_id uuid, _units integer, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _turn integer;
BEGIN
  IF _tracker.points_per_unit IS NULL OR _faction_id IS NULL
     OR _units IS NULL OR _units <= 0 THEN
    RETURN;
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _tracker.event_id;
  PERFORM public.apply_score_caps(
    _tracker.event_id, NULL, _faction_id,
    _tracker.points_per_unit * _units, COALESCE(_turn, 0),
    _reason, 'public', false, false, true, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_tracker_value(_tracker_id uuid, _faction_id uuid, _delta integer, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t public.trackers;
  _turn integer;
  _from integer := 0;
  _to integer;
BEGIN
  SELECT * INTO _t FROM public.trackers WHERE id = _tracker_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Tracker not found'; END IF;
  IF NOT public.is_event_staff(_t.event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF _t.kind <> 'counter' THEN RAISE EXCEPTION 'That tracker is not a counter'; END IF;
  IF _t.scope = 'global' THEN _faction_id := NULL; END IF;

  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;

  SELECT value INTO _from FROM public.tracker_values
   WHERE tracker_id = _tracker_id AND faction_id IS NOT DISTINCT FROM _faction_id;
  _from := COALESCE(_from, 0);
  _to := GREATEST(_from + COALESCE(_delta, 0), 0);

  INSERT INTO public.tracker_values (tracker_id, faction_id, value)
  VALUES (_tracker_id, _faction_id, _to)
  ON CONFLICT (tracker_id, faction_id) DO UPDATE SET value = EXCLUDED.value;

  INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, faction_id, changed_by, reason)
  VALUES (_t.event_id, _tracker_id, NULL, COALESCE(_turn, 0), _from::text, _to::text, _faction_id, auth.uid(), NULLIF(btrim(COALESCE(_reason, '')), ''));

  IF _to > _from THEN
    PERFORM public.tracker_award(_t, _faction_id, _to - _from,
      COALESCE(NULLIF(btrim(COALESCE(_reason, '')), ''), _t.name || ' advanced'));
  END IF;

  RETURN jsonb_build_object('from', _from, 'to', _to);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_tracker_item_state(_item_id uuid, _state text, _held_by uuid DEFAULT NULL, _reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _i public.tracker_items;
  _t public.trackers;
  _turn integer;
  _from text;
  _faction uuid;
BEGIN
  SELECT * INTO _i FROM public.tracker_items WHERE id = _item_id;
  IF _i.id IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  SELECT * INTO _t FROM public.trackers WHERE id = _i.tracker_id;
  IF NOT public.is_event_staff(_t.event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_t.states, '[]'::jsonb)) s
    WHERE s ->> 'key' = _state
  ) THEN
    RAISE EXCEPTION 'That is not one of this tracker''s states';
  END IF;

  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;
  _from := _i.state;
  _faction := COALESCE(_held_by, _i.held_by);

  UPDATE public.tracker_items
     SET state = _state, held_by = _faction
   WHERE id = _item_id;

  INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, faction_id, changed_by, reason)
  VALUES (_t.event_id, _t.id, _item_id, COALESCE(_turn, 0), _from, _state, _faction, auth.uid(), NULLIF(btrim(COALESCE(_reason, '')), ''));

  IF _t.points_state IS NOT NULL AND _state = _t.points_state AND _from IS DISTINCT FROM _state THEN
    PERFORM public.tracker_award(_t, _faction, 1,
      COALESCE(NULLIF(btrim(COALESCE(_reason, '')), ''),
        _i.label || ' ' || COALESCE((
          SELECT lower(s ->> 'label') FROM jsonb_array_elements(COALESCE(_t.states, '[]'::jsonb)) s
          WHERE s ->> 'key' = _state LIMIT 1), _state)));
  END IF;

  RETURN jsonb_build_object('from', _from, 'to', _state);
END;
$$;

CREATE OR REPLACE FUNCTION public.reveal_tracker_items(_tracker_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t public.trackers;
  _turn integer;
  _row public.tracker_items;
  _count integer := 0;
BEGIN
  SELECT * INTO _t FROM public.trackers WHERE id = _tracker_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Tracker not found'; END IF;
  IF NOT public.is_event_staff(_t.event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;

  FOR _row IN SELECT * FROM public.tracker_items WHERE tracker_id = _tracker_id AND hidden LOOP
    UPDATE public.tracker_items SET hidden = false WHERE id = _row.id;
    INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, changed_by, reason)
    VALUES (_t.event_id, _tracker_id, _row.id, COALESCE(_turn, 0), 'hidden', 'revealed', auth.uid(), 'Revealed');
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_tracker_items(_tracker_id uuid, _state text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _t public.trackers;
  _turn integer;
  _row public.tracker_items;
  _count integer := 0;
BEGIN
  SELECT * INTO _t FROM public.trackers WHERE id = _tracker_id;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'Tracker not found'; END IF;
  IF NOT public.is_event_staff(_t.event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(_t.states, '[]'::jsonb)) s WHERE s ->> 'key' = _state
  ) THEN
    RAISE EXCEPTION 'That is not one of this tracker''s states';
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _t.event_id;

  FOR _row IN SELECT * FROM public.tracker_items WHERE tracker_id = _tracker_id AND state IS DISTINCT FROM _state LOOP
    UPDATE public.tracker_items SET state = _state WHERE id = _row.id;
    INSERT INTO public.tracker_log (event_id, tracker_id, item_id, turn, from_value, to_value, faction_id, changed_by, reason)
    VALUES (_t.event_id, _tracker_id, _row.id, COALESCE(_turn, 0), _row.state, _state, _row.held_by, auth.uid(), 'Reset');
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_tracker_change(_tracker_id uuid, _item_id uuid, _requested_value text, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _player uuid := public.my_player_id();
  _event uuid := public.my_player_event_id();
  _turn integer;
  _id uuid;
BEGIN
  IF _player IS NULL THEN RAISE EXCEPTION 'Sign in with your player code first'; END IF;
  IF NOT public.tracker_visible_to_me(_tracker_id) THEN
    RAISE EXCEPTION 'You cannot see that tracker';
  END IF;
  IF _item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tracker_items i
    WHERE i.id = _item_id AND i.tracker_id = _tracker_id AND NOT i.hidden
  ) THEN
    RAISE EXCEPTION 'That item is not available to request';
  END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id = _event;

  INSERT INTO public.tracker_requests (event_id, tracker_id, item_id, player_id, requested_value, note, turn)
  VALUES (_event, _tracker_id, _item_id, _player,
          NULLIF(btrim(COALESCE(_requested_value, '')), ''),
          NULLIF(btrim(COALESCE(_note, '')), ''), COALESCE(_turn, 0))
  RETURNING id INTO _id;
  RETURN _id;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_tracker_request(_request_id uuid, _value text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r public.tracker_requests;
  _t public.trackers;
  _faction uuid;
  _result jsonb;
  _wanted text;
BEGIN
  SELECT * INTO _r FROM public.tracker_requests WHERE id = _request_id;
  IF _r.id IS NULL THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF NOT public.is_event_staff(_r.event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  IF _r.status <> 'pending' THEN RAISE EXCEPTION 'That request has already been reviewed'; END IF;

  SELECT * INTO _t FROM public.trackers WHERE id = _r.tracker_id;
  SELECT faction_id INTO _faction FROM public.players WHERE id = _r.player_id;
  _wanted := COALESCE(NULLIF(btrim(COALESCE(_value, '')), ''), _r.requested_value);

  IF _r.item_id IS NOT NULL THEN
    IF _wanted IS NULL THEN RAISE EXCEPTION 'Choose the state to set'; END IF;
    _result := public.set_tracker_item_state(_r.item_id, _wanted, _faction, _r.note);
  ELSE
    _result := public.adjust_tracker_value(_r.tracker_id,
      CASE WHEN _t.scope = 'global' THEN NULL ELSE _faction END,
      COALESCE(NULLIF(_wanted, '')::integer, 1), _r.note);
  END IF;

  UPDATE public.tracker_requests
     SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = _request_id;

  RETURN _result;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tracker_request(_request_id uuid, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _event uuid;
BEGIN
  SELECT event_id INTO _event FROM public.tracker_requests WHERE id = _request_id;
  IF _event IS NULL THEN RAISE EXCEPTION 'Request not found'; END IF;
  IF NOT public.is_event_staff(_event) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;
  UPDATE public.tracker_requests
     SET status = 'rejected', review_note = NULLIF(btrim(COALESCE(_note, '')), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   WHERE id = _request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.tracker_snapshot(_event_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'kind', t.kind,
    'values', COALESCE((SELECT jsonb_agg(jsonb_build_object('faction_id', v.faction_id, 'value', v.value))
                          FROM public.tracker_values v WHERE v.tracker_id = t.id), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'state', i.state, 'held_by', i.held_by, 'hidden', i.hidden))
                          FROM public.tracker_items i WHERE i.tracker_id = t.id), '[]'::jsonb)
  ) ORDER BY t.sort_order), '[]'::jsonb)
  FROM public.trackers t WHERE t.event_id = _event_id AND t.enabled;
$$;

CREATE OR REPLACE FUNCTION public.advance_turn(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _next integer;
  _expired jsonb;
  _activated uuid[];
  _released uuid[];
  _sent uuid[];
  _archived uuid[];
  _changes jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  UPDATE public.events SET current_turn = current_turn + 1
  WHERE id = _event_id
  RETURNING current_turn INTO _next;

  IF _next IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  WITH done AS (
    UPDATE public.effects e SET status = 'expired'
    FROM public.effects prior
    WHERE prior.id = e.id
      AND e.event_id = _event_id
      AND e.status IN ('active', 'pending')
      AND e.duration_turns IS NOT NULL
      AND e.starts_on_turn + e.duration_turns <= _next
    RETURNING e.id AS id, prior.status AS prior_status
  )
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('id', id, 'prior_status', prior_status)),
    '[]'::jsonb
  ) INTO _expired FROM done;

  WITH live AS (
    UPDATE public.effects SET status = 'active'
    WHERE event_id = _event_id AND status = 'pending' AND starts_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _activated FROM live;

  WITH freed AS (
    UPDATE public.score_events SET released_on_turn = _next
    WHERE event_id = _event_id AND released_on_turn IS NULL
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _released FROM freed;

  WITH out AS (
    UPDATE public.posts SET status = 'sent', sent_at = now()
    WHERE event_id = _event_id AND status = 'queued' AND fires_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _sent FROM out;

  WITH shelved AS (
    UPDATE public.posts SET archived_at = now()
    WHERE event_id = _event_id
      AND status = 'sent'
      AND NOT pinned
      AND archived_at IS NULL
      AND deleted_at IS NULL
      AND expires_on_turn IS NOT NULL
      AND expires_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _archived FROM shelved;

  _changes := jsonb_build_object(
    'archived_posts', to_jsonb(_archived),
    'expired_effects', _expired,
    'activated_effects', to_jsonb(_activated),
    'released_scores', to_jsonb(_released),
    'sent_posts', to_jsonb(_sent),
    'tracker_snapshot', public.tracker_snapshot(_event_id)
  );

  INSERT INTO public.turn_log (event_id, turn, changes, created_by)
  VALUES (_event_id, _next, _changes, auth.uid());

  RETURN jsonb_build_object('turn', _next, 'changes', _changes);
END;
$function$;

CREATE OR REPLACE FUNCTION public.undo_turn(_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _log public.turn_log;
  _el jsonb;
  _tl public.tracker_log;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  PERFORM 1 FROM public.events WHERE id = _event_id FOR UPDATE;

  SELECT * INTO _log FROM public.turn_log
  WHERE event_id = _event_id ORDER BY turn DESC, created_at DESC LIMIT 1;

  IF _log.id IS NULL THEN
    RAISE EXCEPTION 'Nothing to undo';
  END IF;

  FOR _el IN SELECT jsonb_array_elements(COALESCE(_log.changes -> 'expired_effects', '[]'::jsonb))
  LOOP
    IF jsonb_typeof(_el) = 'string' THEN
      UPDATE public.effects SET status = 'active' WHERE id = (_el #>> '{}')::uuid;
    ELSE
      UPDATE public.effects
      SET status = COALESCE(_el ->> 'prior_status', 'active')
      WHERE id = (_el ->> 'id')::uuid;
    END IF;
  END LOOP;

  UPDATE public.effects SET status = 'pending'
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'activated_effects'))::uuid);

  UPDATE public.score_events SET released_on_turn = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'released_scores'))::uuid);

  DELETE FROM public.post_reads
  WHERE post_id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'sent_posts'))::uuid);

  UPDATE public.posts SET status = 'queued', sent_at = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'sent_posts'))::uuid);

  UPDATE public.posts SET archived_at = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(COALESCE(_log.changes -> 'archived_posts', '[]'::jsonb)))::uuid);

  FOR _tl IN
    SELECT * FROM public.tracker_log
    WHERE event_id = _event_id AND turn = _log.turn
    ORDER BY created_at DESC, id DESC
  LOOP
    IF _tl.item_id IS NOT NULL THEN
      IF _tl.to_value = 'revealed' AND _tl.from_value = 'hidden' THEN
        UPDATE public.tracker_items SET hidden = true WHERE id = _tl.item_id;
      ELSIF _tl.from_value IS NOT NULL THEN
        UPDATE public.tracker_items SET state = _tl.from_value WHERE id = _tl.item_id;
      END IF;
    ELSIF _tl.from_value IS NOT NULL THEN
      UPDATE public.tracker_values SET value = _tl.from_value::integer
      WHERE tracker_id = _tl.tracker_id AND faction_id IS NOT DISTINCT FROM _tl.faction_id;
    END IF;
  END LOOP;

  DELETE FROM public.tracker_log WHERE event_id = _event_id AND turn = _log.turn;

  UPDATE public.events SET current_turn = GREATEST(current_turn - 1, 0) WHERE id = _event_id;

  DELETE FROM public.turn_log WHERE id = _log.id;

  RETURN jsonb_build_object('turn', GREATEST(_log.turn - 1, 0));
END;
$function$;