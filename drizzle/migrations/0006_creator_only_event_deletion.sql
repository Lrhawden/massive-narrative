DROP POLICY IF EXISTS "events admin delete" ON public.events;

CREATE POLICY "events creator delete"
ON public.events
FOR DELETE
TO authenticated
USING (created_by = auth.uid());