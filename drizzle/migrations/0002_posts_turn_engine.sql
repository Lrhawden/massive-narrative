-- Narrative posts, read receipts and the turn engine

CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  author_id uuid DEFAULT auth.uid(),
  title text NOT NULL,
  body text,
  mode text NOT NULL DEFAULT 'manual',
  fires_on_turn integer,
  target_type text NOT NULL DEFAULT 'all',
  target_faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  target_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;
GRANT ALL ON public.posts TO service_role;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "posts staff write" ON public.posts FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "posts player read" ON public.posts FOR SELECT TO authenticated
  USING (
    public.is_event_staff(event_id)
    OR (
      event_id = public.my_player_event_id()
      AND status = 'sent'
      AND (
        target_type = 'all'
        OR (target_type = 'faction' AND target_faction_id = public.my_faction_id())
        OR (target_type = 'player' AND target_player_id = public.my_player_id())
      )
    )
  );

CREATE INDEX posts_event_status_idx ON public.posts (event_id, status);

CREATE TABLE public.post_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, player_id)
);

GRANT SELECT, INSERT, DELETE ON public.post_reads TO authenticated;
GRANT ALL ON public.post_reads TO service_role;
ALTER TABLE public.post_reads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "post reads own" ON public.post_reads FOR SELECT TO authenticated
  USING (
    player_id = public.my_player_id()
    OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND public.is_event_staff(p.event_id))
  );

CREATE POLICY "post reads insert own" ON public.post_reads FOR INSERT TO authenticated
  WITH CHECK (player_id = public.my_player_id());

CREATE TABLE public.turn_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  turn integer NOT NULL,
  changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.turn_log TO authenticated;
GRANT ALL ON public.turn_log TO service_role;
ALTER TABLE public.turn_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "turn log staff" ON public.turn_log FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

-- Preview of what an advance would do (staff only)
CREATE OR REPLACE FUNCTION public.preview_advance_turn(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _next integer;
  _result jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  SELECT current_turn + 1 INTO _next FROM public.events WHERE id = _event_id;
  IF _next IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  SELECT jsonb_build_object(
    'next_turn', _next,
    'activating', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.effects
      WHERE event_id = _event_id AND status = 'pending' AND starts_on_turn <= _next), '[]'::jsonb),
    'expiring', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.effects
      WHERE event_id = _event_id AND status IN ('active', 'pending') AND duration_turns IS NOT NULL
        AND starts_on_turn + duration_turns <= _next), '[]'::jsonb),
    'posts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title))
      FROM public.posts
      WHERE event_id = _event_id AND status = 'queued' AND fires_on_turn = _next), '[]'::jsonb),
    'banked_points', COALESCE((SELECT sum(points) FROM public.score_events
      WHERE event_id = _event_id AND released_on_turn IS NULL), 0),
    'banked_rows', (SELECT count(*) FROM public.score_events
      WHERE event_id = _event_id AND released_on_turn IS NULL)
  ) INTO _result;

  RETURN _result;
END;
$$;

-- All-or-nothing turn advance
CREATE OR REPLACE FUNCTION public.advance_turn(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _next integer;
  _expired uuid[];
  _activated uuid[];
  _released uuid[];
  _sent uuid[];
  _changes jsonb;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  UPDATE public.events SET current_turn = current_turn + 1
  WHERE id = _event_id
  RETURNING current_turn INTO _next;

  IF _next IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  -- 2. expire effects whose window has closed
  WITH done AS (
    UPDATE public.effects SET status = 'expired'
    WHERE event_id = _event_id
      AND status IN ('active', 'pending')
      AND duration_turns IS NOT NULL
      AND starts_on_turn + duration_turns <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _expired FROM done;

  -- 3. activate pending effects that have come due
  WITH live AS (
    UPDATE public.effects SET status = 'active'
    WHERE event_id = _event_id AND status = 'pending' AND starts_on_turn <= _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _activated FROM live;

  -- 4. release every banked score row
  WITH freed AS (
    UPDATE public.score_events SET released_on_turn = _next
    WHERE event_id = _event_id AND released_on_turn IS NULL
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _released FROM freed;

  -- 5. send queued posts for this turn
  WITH out AS (
    UPDATE public.posts SET status = 'sent', sent_at = now()
    WHERE event_id = _event_id AND status = 'queued' AND fires_on_turn = _next
    RETURNING id
  ) SELECT COALESCE(array_agg(id), '{}') INTO _sent FROM out;

  _changes := jsonb_build_object(
    'expired_effects', to_jsonb(_expired),
    'activated_effects', to_jsonb(_activated),
    'released_scores', to_jsonb(_released),
    'sent_posts', to_jsonb(_sent)
  );

  -- 6. record it
  INSERT INTO public.turn_log (event_id, turn, changes, created_by)
  VALUES (_event_id, _next, _changes, auth.uid());

  RETURN jsonb_build_object('turn', _next, 'changes', _changes);
END;
$$;

-- Reverse the most recent turn
CREATE OR REPLACE FUNCTION public.undo_turn(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _log public.turn_log;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Not authorised for this event';
  END IF;

  SELECT * INTO _log FROM public.turn_log
  WHERE event_id = _event_id ORDER BY turn DESC, created_at DESC LIMIT 1;

  IF _log.id IS NULL THEN
    RAISE EXCEPTION 'Nothing to undo';
  END IF;

  UPDATE public.effects SET status = 'active'
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'expired_effects'))::uuid);

  UPDATE public.effects SET status = 'pending'
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'activated_effects'))::uuid);

  UPDATE public.score_events SET released_on_turn = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'released_scores'))::uuid);

  UPDATE public.posts SET status = 'queued', sent_at = NULL
  WHERE id IN (SELECT (jsonb_array_elements_text(_log.changes -> 'sent_posts'))::uuid);

  UPDATE public.events SET current_turn = GREATEST(current_turn - 1, 0) WHERE id = _event_id;

  DELETE FROM public.turn_log WHERE id = _log.id;

  RETURN jsonb_build_object('turn', GREATEST(_log.turn - 1, 0));
END;
$$;

-- Live updates for players and staff
ALTER PUBLICATION supabase_realtime ADD TABLE public.posts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.effects;
ALTER PUBLICATION supabase_realtime ADD TABLE public.events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.score_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.objectives;
ALTER TABLE public.posts REPLICA IDENTITY FULL;
ALTER TABLE public.effects REPLICA IDENTITY FULL;
ALTER TABLE public.events REPLICA IDENTITY FULL;
ALTER TABLE public.score_events REPLICA IDENTITY FULL;
ALTER TABLE public.objectives REPLICA IDENTITY FULL;
