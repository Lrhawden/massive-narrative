ALTER TABLE public.posts ADD COLUMN hero_media_id uuid REFERENCES public.media(id) ON DELETE SET NULL;
ALTER TABLE public.posts ADD COLUMN reveal_mode text NOT NULL DEFAULT 'instant' CHECK (reveal_mode IN ('instant','media_first','media_only'));
ALTER TABLE public.posts ADD COLUMN reveal_delay_ms integer NOT NULL DEFAULT 2500;

ALTER TABLE public.effects ADD COLUMN media_id uuid REFERENCES public.media(id) ON DELETE SET NULL;
ALTER TABLE public.objectives ADD COLUMN media_id uuid REFERENCES public.media(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS posts_hero_media_idx ON public.posts(hero_media_id);
CREATE INDEX IF NOT EXISTS effects_media_idx ON public.effects(media_id);
CREATE INDEX IF NOT EXISTS objectives_media_idx ON public.objectives(media_id);

-- Players may only read media actually referenced by something they can already see.
DROP POLICY IF EXISTS "Players read media in their event" ON public.media;

CREATE POLICY "Players read referenced media" ON public.media
  FOR SELECT TO authenticated
  USING (
    event_id = public.my_player_event_id()
    AND (
      EXISTS (SELECT 1 FROM public.post_media pm WHERE pm.media_id = media.id)
      OR EXISTS (SELECT 1 FROM public.posts p WHERE p.hero_media_id = media.id)
      OR EXISTS (SELECT 1 FROM public.effects e WHERE e.media_id = media.id)
      OR EXISTS (SELECT 1 FROM public.objectives o WHERE o.media_id = media.id)
      OR EXISTS (SELECT 1 FROM public.senders s WHERE s.avatar_media_id = media.id)
    )
  );