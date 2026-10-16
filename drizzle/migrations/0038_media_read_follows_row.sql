DROP POLICY IF EXISTS "Event staff and players read campaign media" ON storage.objects;
CREATE POLICY "Event staff and players read campaign media"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'campaign-media'
  AND (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.media m
      WHERE m.storage_path = storage.objects.name
        AND (m.event_id = public.my_player_event_id()
             OR public.is_event_staff(m.event_id))
    )
  )
);