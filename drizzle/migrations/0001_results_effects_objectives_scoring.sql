-- Helper functions ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_player_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT id FROM public.players WHERE auth_user_id = auth.uid() LIMIT 1 $$;

CREATE OR REPLACE FUNCTION public.my_faction_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT faction_id FROM public.players WHERE auth_user_id = auth.uid() LIMIT 1 $$;

-- results ----------------------------------------------------------------
CREATE TABLE public.results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  submitted_by uuid REFERENCES public.players(id) ON DELETE SET NULL,
  notes text,
  status text NOT NULL DEFAULT 'pending',
  reject_reason text,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.results TO authenticated;
GRANT ALL ON public.results TO service_role;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "results read" ON public.results FOR SELECT TO authenticated
USING (
  public.is_match_participant(match_id)
  OR EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id))
);
CREATE POLICY "results player insert" ON public.results FOR INSERT TO authenticated
WITH CHECK (public.is_match_participant(match_id) AND submitted_by = public.my_player_id());
CREATE POLICY "results staff write" ON public.results FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id)));
CREATE POLICY "results staff delete" ON public.results FOR DELETE TO authenticated
USING (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id)));

-- effect_definitions -----------------------------------------------------
CREATE TABLE public.effect_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  category text NOT NULL DEFAULT 'narrative',
  target_type text NOT NULL DEFAULT 'all',
  default_start_turn integer NOT NULL DEFAULT 1,
  default_duration integer,
  visibility text NOT NULL DEFAULT 'public',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.effect_definitions TO authenticated;
GRANT ALL ON public.effect_definitions TO service_role;
ALTER TABLE public.effect_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "definitions staff all" ON public.effect_definitions FOR ALL TO authenticated
USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

-- effects ----------------------------------------------------------------
CREATE TABLE public.effects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  source_match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  source_definition_id uuid REFERENCES public.effect_definitions(id) ON DELETE SET NULL,
  created_by uuid,
  title text NOT NULL,
  body text,
  category text NOT NULL DEFAULT 'narrative',
  target_type text NOT NULL DEFAULT 'all',
  target_faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  target_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  starts_on_turn integer NOT NULL DEFAULT 1,
  duration_turns integer,
  status text NOT NULL DEFAULT 'pending',
  visibility text NOT NULL DEFAULT 'public',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.effects TO authenticated;
GRANT ALL ON public.effects TO service_role;
ALTER TABLE public.effects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "effects staff all" ON public.effects FOR ALL TO authenticated
USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));
CREATE POLICY "effects player read" ON public.effects FOR SELECT TO authenticated
USING (
  event_id = public.my_player_event_id()
  AND status IN ('active', 'expired')
  AND (
    visibility = 'public'
    OR (visibility = 'faction' AND target_faction_id IS NOT NULL AND target_faction_id = public.my_faction_id())
    OR (visibility = 'player' AND target_player_id IS NOT NULL AND target_player_id = public.my_player_id())
  )
);

-- objectives -------------------------------------------------------------
CREATE TABLE public.objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  points integer NOT NULL DEFAULT 0,
  visibility text NOT NULL DEFAULT 'public',
  assigned_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  assigned_faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.objectives TO authenticated;
GRANT ALL ON public.objectives TO service_role;
ALTER TABLE public.objectives ENABLE ROW LEVEL SECURITY;
CREATE POLICY "objectives staff all" ON public.objectives FOR ALL TO authenticated
USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));
CREATE POLICY "objectives player read" ON public.objectives FOR SELECT TO authenticated
USING (
  event_id = public.my_player_event_id()
  AND visibility <> 'dm_only'
  AND (
    visibility = 'public'
    OR (visibility = 'faction' AND assigned_faction_id IS NOT NULL AND assigned_faction_id = public.my_faction_id())
    OR (visibility = 'player' AND assigned_player_id IS NOT NULL AND assigned_player_id = public.my_player_id())
  )
);

-- score_events -----------------------------------------------------------
CREATE TABLE public.score_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  faction_id uuid REFERENCES public.factions(id) ON DELETE CASCADE,
  player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  source_match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  points integer NOT NULL DEFAULT 0,
  reason text,
  visibility text NOT NULL DEFAULT 'public',
  released_on_turn integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.score_events TO authenticated;
GRANT ALL ON public.score_events TO service_role;
ALTER TABLE public.score_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "score staff all" ON public.score_events FOR ALL TO authenticated
USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));
CREATE POLICY "score player read" ON public.score_events FOR SELECT TO authenticated
USING (
  event_id = public.my_player_event_id()
  AND released_on_turn IS NOT NULL
  AND (
    visibility = 'public'
    OR (visibility = 'faction' AND faction_id IS NOT NULL AND faction_id = public.my_faction_id())
    OR (visibility = 'player' AND player_id IS NOT NULL AND player_id = public.my_player_id())
  )
);