-- PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT 'Staff',
  is_admin BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- EVENTS
CREATE TABLE public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'setup' CHECK (status IN ('setup','prep','narrative','complete')),
  current_turn INT NOT NULL DEFAULT 0,
  created_by UUID NOT NULL DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT ALL ON public.events TO service_role;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

-- EVENT STAFF
CREATE TABLE public.event_staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL DEFAULT 'dm' CHECK (role IN ('admin','dm')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_staff TO authenticated;
GRANT ALL ON public.event_staff TO service_role;
ALTER TABLE public.event_staff ENABLE ROW LEVEL SECURITY;

-- FACTIONS
CREATE TABLE public.factions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  colour TEXT NOT NULL DEFAULT '#8b1e1e',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.factions TO authenticated;
GRANT ALL ON public.factions TO service_role;
ALTER TABLE public.factions ENABLE ROW LEVEL SECURITY;

-- PLAYERS
CREATE TABLE public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  faction_id UUID REFERENCES public.factions(id) ON DELETE SET NULL,
  login_code TEXT NOT NULL UNIQUE CHECK (char_length(login_code) = 6),
  auth_user_id UUID,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.players TO authenticated;
GRANT ALL ON public.players TO service_role;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

-- GAME SYSTEMS
CREATE TABLE public.game_systems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_systems TO authenticated;
GRANT ALL ON public.game_systems TO service_role;
ALTER TABLE public.game_systems ENABLE ROW LEVEL SECURITY;

-- MATCHES
CREATE TABLE public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  system_id UUID REFERENCES public.game_systems(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  mission TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','submitted','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.matches TO authenticated;
GRANT ALL ON public.matches TO service_role;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;

-- MATCH PARTICIPANTS
CREATE TABLE public.match_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('attacker','defender','player')),
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (match_id, player_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.match_participants TO authenticated;
GRANT ALL ON public.match_participants TO service_role;
ALTER TABLE public.match_participants ENABLE ROW LEVEL SECURITY;

-- HELPERS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin)
$$;

CREATE OR REPLACE FUNCTION public.is_event_staff(_event_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.event_staff WHERE event_id = _event_id AND user_id = auth.uid()
  )
$$;

CREATE OR REPLACE FUNCTION public.my_player_event_id()
RETURNS UUID LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT event_id FROM public.players WHERE auth_user_id = auth.uid() LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_match_participant(_match_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.match_participants mp
    JOIN public.players p ON p.id = mp.player_id
    WHERE mp.match_id = _match_id AND p.auth_user_id = auth.uid()
  )
$$;

-- POLICIES
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_admin());
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "events staff read" ON public.events FOR SELECT TO authenticated
  USING (public.is_event_staff(id) OR id = public.my_player_event_id());
CREATE POLICY "events admin insert" ON public.events FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "events staff update" ON public.events FOR UPDATE TO authenticated USING (public.is_event_staff(id)) WITH CHECK (public.is_event_staff(id));
CREATE POLICY "events admin delete" ON public.events FOR DELETE TO authenticated USING (public.is_admin());

CREATE POLICY "event_staff read" ON public.event_staff FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "event_staff admin write" ON public.event_staff FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "factions read" ON public.factions FOR SELECT TO authenticated
  USING (public.is_event_staff(event_id) OR event_id = public.my_player_event_id());
CREATE POLICY "factions staff write" ON public.factions FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "players read" ON public.players FOR SELECT TO authenticated
  USING (public.is_event_staff(event_id) OR auth_user_id = auth.uid());
CREATE POLICY "players staff write" ON public.players FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "systems read" ON public.game_systems FOR SELECT TO authenticated
  USING (public.is_event_staff(event_id) OR event_id = public.my_player_event_id());
CREATE POLICY "systems staff write" ON public.game_systems FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "matches read" ON public.matches FOR SELECT TO authenticated
  USING (public.is_event_staff(event_id) OR public.is_match_participant(id));
CREATE POLICY "matches staff write" ON public.matches FOR ALL TO authenticated
  USING (public.is_event_staff(event_id)) WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "participants read" ON public.match_participants FOR SELECT TO authenticated
  USING (
    public.is_match_participant(match_id)
    OR EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id))
  );
CREATE POLICY "participants staff write" ON public.match_participants FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.matches m WHERE m.id = match_id AND public.is_event_staff(m.event_id)));
