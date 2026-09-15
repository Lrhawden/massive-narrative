CREATE OR REPLACE FUNCTION public.delete_event(_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _event_name text;
  _storage_paths jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT name
  INTO _event_name
  FROM public.events
  WHERE id = _event_id
    AND created_by = auth.uid()
  FOR UPDATE;

  IF _event_name IS NULL THEN
    RAISE EXCEPTION 'Only the event creator can delete this event';
  END IF;

  SELECT COALESCE(jsonb_agg(path), '[]'::jsonb)
  INTO _storage_paths
  FROM (
    SELECT DISTINCT m.storage_path AS path
    FROM public.media m
    WHERE m.event_id = _event_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.media shared
        WHERE shared.storage_path = m.storage_path
          AND shared.event_id <> _event_id
      )
  ) unused_paths;

  DELETE FROM public.events
  WHERE id = _event_id
    AND created_by = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event could not be deleted';
  END IF;

  RETURN jsonb_build_object(
    'event_name', _event_name,
    'storage_paths', _storage_paths
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_event(uuid) TO authenticated;