-- Player objective claims with DM approval. Additive only.

ALTER TABLE public.objectives ADD COLUMN IF NOT EXISTS claim_limit text NOT NULL
  DEFAULT 'per_player_once';

DO $mig$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'objectives_claim_limit_check') THEN
    ALTER TABLE public.objectives ADD CONSTRAINT objectives_claim_limit_check
      CHECK (claim_limit IN ('per_player_once','per_player_repeatable',
                             'once_per_faction','once_per_event'));
  END IF;
END $mig$;

CREATE TABLE IF NOT EXISTS public.objective_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  objective_id uuid NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  claimed_on_turn integer NOT NULL,
  notes text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  score_event_id uuid REFERENCES public.score_events(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.objective_claims TO authenticated;
GRANT ALL ON public.objective_claims TO service_role;

-- Live-claim limits depend on the objective's claim_limit, so they are enforced
-- inside claim_objective() rather than by a partial unique index.
CREATE INDEX IF NOT EXISTS objective_claims_live_idx
  ON public.objective_claims (objective_id, player_id, status);

CREATE INDEX IF NOT EXISTS objective_claims_event_status_idx
  ON public.objective_claims (event_id, status);

ALTER TABLE public.objective_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage claims" ON public.objective_claims;
CREATE POLICY "Staff manage claims" ON public.objective_claims
  FOR ALL TO authenticated
  USING (public.is_event_staff(event_id) OR public.is_admin())
  WITH CHECK (public.is_event_staff(event_id) OR public.is_admin());

DROP POLICY IF EXISTS "Players read own claims" ON public.objective_claims;
CREATE POLICY "Players read own claims" ON public.objective_claims
  FOR SELECT TO authenticated
  USING (player_id = public.my_player_id());

DROP POLICY IF EXISTS "Players lodge own claims" ON public.objective_claims;
CREATE POLICY "Players lodge own claims" ON public.objective_claims
  FOR INSERT TO authenticated
  WITH CHECK (
    player_id = public.my_player_id()
    AND event_id = public.my_player_event_id()
    AND status = 'pending'
    AND score_event_id IS NULL
    AND EXISTS (
      SELECT 1 FROM public.objectives o
      WHERE o.id = objective_id
        AND o.event_id = public.my_player_event_id()
        AND (
          o.visibility = 'public'
          OR (o.visibility = 'faction' AND o.assigned_faction_id = public.my_faction_id())
          OR (o.visibility = 'player' AND o.assigned_player_id = public.my_player_id())
        )
    )
  );

CREATE OR REPLACE FUNCTION public.claim_objective(_objective_id uuid, _notes text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _player_id uuid := public.my_player_id();
  _faction_id uuid := public.my_faction_id();
  _event_id uuid := public.my_player_event_id();
  _obj record;
  _turn integer;
  _claim_id uuid;
BEGIN
  IF _player_id IS NULL THEN
    RAISE EXCEPTION 'Enter your player code first';
  END IF;

  SELECT * INTO _obj FROM public.objectives WHERE id = _objective_id;
  IF _obj.id IS NULL OR _obj.event_id <> _event_id THEN
    RAISE EXCEPTION 'That objective is not part of your campaign';
  END IF;

  IF NOT (
    _obj.visibility = 'public'
    OR (_obj.visibility = 'faction' AND _obj.assigned_faction_id = _faction_id)
    OR (_obj.visibility = 'player' AND _obj.assigned_player_id = _player_id)
  ) THEN
    RAISE EXCEPTION 'That objective is not part of your campaign';
  END IF;

  IF _obj.claim_limit = 'per_player_once' THEN
    IF EXISTS (
      SELECT 1 FROM public.objective_claims
      WHERE objective_id = _objective_id AND player_id = _player_id
        AND status IN ('pending','approved')
    ) THEN
      RAISE EXCEPTION 'You have already claimed this';
    END IF;
  ELSIF _obj.claim_limit = 'once_per_faction' THEN
    IF EXISTS (
      SELECT 1 FROM public.objective_claims c
      JOIN public.players p ON p.id = c.player_id
      WHERE c.objective_id = _objective_id AND c.status = 'approved'
        AND p.faction_id IS NOT NULL AND p.faction_id = _faction_id
    ) THEN
      RAISE EXCEPTION 'Your faction has already claimed this';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.objective_claims
      WHERE objective_id = _objective_id AND player_id = _player_id AND status = 'pending'
    ) THEN
      RAISE EXCEPTION 'Your claim is already waiting with the DM';
    END IF;
  ELSIF _obj.claim_limit = 'once_per_event' THEN
    IF EXISTS (
      SELECT 1 FROM public.objective_claims
      WHERE objective_id = _objective_id AND status = 'approved'
    ) THEN
      RAISE EXCEPTION 'Someone has already claimed this first';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.objective_claims
      WHERE objective_id = _objective_id AND player_id = _player_id AND status = 'pending'
    ) THEN
      RAISE EXCEPTION 'Your claim is already waiting with the DM';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM public.objective_claims
      WHERE objective_id = _objective_id AND player_id = _player_id AND status = 'pending'
    ) THEN
      RAISE EXCEPTION 'Your claim is already waiting with the DM';
    END IF;
  END IF;

  SELECT current_turn INTO _turn FROM public.events WHERE id = _event_id;

  INSERT INTO public.objective_claims
    (event_id, objective_id, player_id, claimed_on_turn, notes, status)
  VALUES (_event_id, _objective_id, _player_id, COALESCE(_turn, 0),
          NULLIF(btrim(COALESCE(_notes, '')), ''), 'pending')
  RETURNING id INTO _claim_id;

  RETURN _claim_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_objective(uuid, text) TO authenticated;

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
  _score_id uuid;
  _award integer;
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

  INSERT INTO public.score_events
    (event_id, faction_id, player_id, points, reason, visibility, released_on_turn)
  VALUES (_claim.event_id, _faction_id, _claim.player_id, _award,
          _obj.title, _obj.visibility, NULL)
  RETURNING id INTO _score_id;

  UPDATE public.objective_claims
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      score_event_id = _score_id
  WHERE id = _claim_id;

  IF _obj.claim_limit IN ('once_per_faction','once_per_event') THEN
    UPDATE public.objectives SET status = 'achieved' WHERE id = _obj.id;
  END IF;

  RETURN jsonb_build_object('claim_id', _claim_id, 'score_event_id', _score_id, 'points', _award);
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_objective_claim(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_objective_claim(_claim_id uuid, _note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _claim record;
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

  UPDATE public.objective_claims
  SET status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = NULLIF(btrim(COALESCE(_note, '')), '')
  WHERE id = _claim_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reject_objective_claim(uuid, text) TO authenticated;

-- Carry claim_limit through cloning and the campaign pack by patching the
-- existing function definitions in place.
DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.clone_event(uuid,text,jsonb)'::regprocedure);
  before_len := length(d);
  d := replace(d,
    '(event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status)
    SELECT',
    '(event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status, claim_limit)
    SELECT');
  d := replace(d,
    '      NULL,
      ''open''
    FROM public.objectives o',
    '      NULL,
      ''open'',
      o.claim_limit
    FROM public.objectives o');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'clone_event objectives block not found';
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
    '(event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status)',
    '(event_id, title, body, points, visibility, assigned_faction_id, assigned_player_id, status, claim_limit)');
  d := replace(d,
    '        _faction_id, _player_id, ''open''
      );',
    '        _faction_id, _player_id, ''open'',
        COALESCE(NULLIF(_row ->> ''claim_limit'', ''''), ''per_player_once'')
      );');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'import_campaign objectives block not found';
  END IF;
  EXECUTE d;
END $mig$;

DO $mig$
DECLARE
  d text;
  before_len int;
BEGIN
  d := pg_get_functiondef('public.export_campaign(uuid)'::regprocedure);
  before_len := length(d);
  d := replace(d,
    '''title'', o.title, ''body'', o.body, ''points'', o.points, ''visibility'', o.visibility,',
    '''title'', o.title, ''body'', o.body, ''points'', o.points, ''visibility'', o.visibility,
        ''claim_limit'', o.claim_limit,');
  IF length(d) = before_len THEN
    RAISE EXCEPTION 'export_campaign objectives block not found';
  END IF;
  EXECUTE d;
END $mig$;