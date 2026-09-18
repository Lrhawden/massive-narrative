DO $patch$
DECLARE
  _def text;
  _old text := 'CASE WHEN COALESCE(_row ->> ''visibility'', ''public'') IN (''public'',''faction'',''staff'')
             THEN _row ->> ''visibility'' ELSE ''public'' END,
        _faction_id, NULLIF(_row ->> ''available_from_turn'', '''')::int,';
  _new text := 'CASE WHEN COALESCE(_row ->> ''visibility'', ''public'') IN (''public'',''faction'',''staff'')
             THEN COALESCE(_row ->> ''visibility'', ''public'') ELSE ''public'' END,
        _faction_id, NULLIF(_row ->> ''available_from_turn'', '''')::int,';
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _def FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'import_campaign';
  IF _def IS NULL OR position(_old IN _def) = 0 THEN
    RAISE EXCEPTION 'import_campaign rules visibility anchor missing';
  END IF;
  EXECUTE replace(_def, _old, _new);
END
$patch$;