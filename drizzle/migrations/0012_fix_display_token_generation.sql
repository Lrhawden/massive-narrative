CREATE OR REPLACE FUNCTION public.configure_display(
  _event_id uuid,
  _enabled boolean,
  _regenerate boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _token text;
BEGIN
  IF NOT public.is_event_staff(_event_id) THEN
    RAISE EXCEPTION 'Only staff for this event can change the display screen';
  END IF;

  SELECT display_token INTO _token FROM public.events WHERE id = _event_id FOR UPDATE;

  IF _token IS NULL OR _regenerate THEN
    LOOP
      _token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', 'xyz');
      _token := substr(_token, 1, 24);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.events WHERE display_token = _token);
    END LOOP;
  END IF;

  UPDATE public.events
     SET display_enabled = _enabled, display_token = _token
   WHERE id = _event_id;

  RETURN jsonb_build_object('display_enabled', _enabled, 'display_token', _token);
END;
$$;

REVOKE ALL ON FUNCTION public.configure_display(uuid, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.configure_display(uuid, boolean, boolean) TO authenticated, service_role;