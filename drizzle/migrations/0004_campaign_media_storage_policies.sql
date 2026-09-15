CREATE POLICY "Signed-in users read campaign media" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'campaign-media');

CREATE POLICY "Staff upload campaign media" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'campaign-media' AND (public.is_admin() OR public.is_event_staff((storage.foldername(name))[1]::uuid)));

CREATE POLICY "Staff update campaign media" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'campaign-media' AND (public.is_admin() OR public.is_event_staff((storage.foldername(name))[1]::uuid)));

CREATE POLICY "Staff delete campaign media" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'campaign-media' AND (public.is_admin() OR public.is_event_staff((storage.foldername(name))[1]::uuid)));
