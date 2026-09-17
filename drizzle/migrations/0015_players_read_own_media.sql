CREATE POLICY "Players read their own uploads"
  ON public.media FOR SELECT
  TO authenticated
  USING (
    uploaded_by = auth.uid()
    AND event_id = public.my_player_event_id()
  );

CREATE POLICY "Players read their portrait"
  ON public.media FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.players p
      WHERE p.avatar_media_id = media.id
        AND p.event_id = media.event_id
    )
  );