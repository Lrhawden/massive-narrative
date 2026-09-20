CREATE TABLE public.moments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES public.media(id) ON DELETE CASCADE,
  caption text,
  tag text CHECK (tag IN ('heroic','disaster','carnage','objective','painting','table','other')),
  turn integer NOT NULL,
  faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  pinned boolean NOT NULL DEFAULT false,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX moments_event_turn_idx ON public.moments (event_id, turn, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.moments TO authenticated;
GRANT ALL ON public.moments TO service_role;

ALTER TABLE public.moments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage moments" ON public.moments
  FOR ALL TO authenticated
  USING (public.is_event_staff(event_id))
  WITH CHECK (public.is_event_staff(event_id));

CREATE POLICY "Players read visible moments" ON public.moments
  FOR SELECT TO authenticated
  USING (NOT hidden AND event_id = public.my_player_event_id());

-- Players and staff can read the photo behind a visible moment.
CREATE POLICY "Players read moment media" ON public.media
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.moments mo
     WHERE mo.media_id = media.id
       AND NOT mo.hidden
       AND mo.event_id = public.my_player_event_id()));

-- Zero-login gallery, keyed on the same display token as the big screen.
CREATE OR REPLACE FUNCTION public.gallery_feed(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _event public.events;
  _factions jsonb;
  _moments jsonb;
BEGIN
  SELECT * INTO _event FROM public.events
   WHERE display_token = _token AND display_enabled LIMIT 1;
  IF _event.id IS NULL THEN RETURN NULL; END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', f.id, 'name', f.name, 'colour', f.colour, 'total', COALESCE(t.total, 0)
         ) ORDER BY COALESCE(t.total, 0) DESC), '[]'::jsonb)
    INTO _factions
  FROM public.factions f
  LEFT JOIN (
    SELECT faction_id, SUM(points) AS total FROM public.score_events
     WHERE event_id = _event.id AND released_on_turn IS NOT NULL
     GROUP BY faction_id
  ) t ON t.faction_id = f.id
  WHERE f.event_id = _event.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', mo.id, 'caption', mo.caption, 'tag', mo.tag, 'turn', mo.turn,
           'pinned', mo.pinned, 'created_at', mo.created_at,
           'faction', f.name, 'faction_colour', f.colour,
           'player', pl.display_name,
           'media', jsonb_build_object(
             'id', m.id, 'kind', m.kind, 'storage_path', m.storage_path,
             'width', m.width, 'height', m.height, 'alt_text', m.alt_text)
         ) ORDER BY mo.turn DESC, mo.pinned DESC, mo.created_at DESC), '[]'::jsonb)
    INTO _moments
  FROM public.moments mo
  JOIN public.media m ON m.id = mo.media_id
  LEFT JOIN public.factions f ON f.id = mo.faction_id
  LEFT JOIN public.players pl ON pl.id = mo.player_id
  WHERE mo.event_id = _event.id AND NOT mo.hidden AND m.storage_path IS NOT NULL;

  RETURN jsonb_build_object(
    'event', jsonb_build_object('id', _event.id, 'name', _event.name,
      'current_turn', _event.current_turn, 'status', _event.status),
    'factions', _factions,
    'moments', _moments,
    'total', jsonb_array_length(_moments)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.gallery_feed(text) TO anon, authenticated, service_role;

-- Merge moments into the big-screen timeline.
DO $patch$
DECLARE _src text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _src
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'display_feed';

  IF position('''moment''' in _src) = 0 THEN
    _src := replace(_src,
'     WHERE m.event_id = _event.id AND m.status = ''approved''
  ) rows;',
'     WHERE m.event_id = _event.id AND m.status = ''approved''

    UNION ALL
    SELECT mo.turn,
           mo.created_at,
           jsonb_build_object(
             ''kind'', ''moment'', ''id'', mo.id, ''turn'', mo.turn,
             ''body'', mo.caption, ''category'', mo.tag, ''pinned'', mo.pinned,
             ''faction'', mf.name, ''faction_colour'', mf.colour,
             ''player'', mp2.display_name,
             ''hero'', jsonb_build_object(
               ''id'', mm2.id, ''kind'', mm2.kind, ''storage_path'', mm2.storage_path,
               ''caption'', mo.caption, ''alt_text'', mm2.alt_text)
           )
      FROM public.moments mo
      JOIN public.media mm2 ON mm2.id = mo.media_id
      LEFT JOIN public.factions mf ON mf.id = mo.faction_id
      LEFT JOIN public.players mp2 ON mp2.id = mo.player_id
     WHERE mo.event_id = _event.id AND NOT mo.hidden AND mm2.storage_path IS NOT NULL
  ) rows;');
    EXECUTE _src;
  END IF;
END
$patch$;
