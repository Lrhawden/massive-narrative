-- Warlord portraits for players (additive only)
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS avatar_media_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'players_avatar_media_id_fkey'
  ) THEN
    ALTER TABLE public.players
      ADD CONSTRAINT players_avatar_media_id_fkey
      FOREIGN KEY (avatar_media_id) REFERENCES public.media(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Players may create media rows inside their own event, for their portrait.
DROP POLICY IF EXISTS "Players add media in their event" ON public.media;
CREATE POLICY "Players add media in their event" ON public.media
  FOR INSERT TO authenticated
  WITH CHECK (
    event_id = public.my_player_event_id()
    AND uploaded_by = auth.uid()
  );

-- Players may upload files into their own event folder.
DROP POLICY IF EXISTS "Players upload their warlord portrait" ON storage.objects;
CREATE POLICY "Players upload their warlord portrait" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campaign-media'
    AND public.my_player_event_id() IS NOT NULL
    AND (storage.foldername(name))[1] = public.my_player_event_id()::text
  );

-- Linking the portrait to the player row is done server-side, so a player can
-- only ever change their own portrait and nothing else about their row.
CREATE OR REPLACE FUNCTION public.set_my_portrait(_media_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _player_id uuid := public.my_player_id();
  _event_id uuid := public.my_player_event_id();
BEGIN
  IF _player_id IS NULL THEN
    RAISE EXCEPTION 'Only players can set a portrait';
  END IF;

  IF _media_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.media m WHERE m.id = _media_id AND m.event_id = _event_id
  ) THEN
    RAISE EXCEPTION 'That picture does not belong to this campaign';
  END IF;

  UPDATE public.players SET avatar_media_id = _media_id WHERE id = _player_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_portrait(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.set_my_portrait(uuid) TO authenticated;
