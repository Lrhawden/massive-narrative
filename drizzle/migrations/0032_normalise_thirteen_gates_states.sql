DO $$
DECLARE
  _event uuid := '9698817f-1dfc-4175-9487-079137dd6d31';
  _tracker uuid;
  _turn int;
  r record;
BEGIN
  SELECT id INTO _tracker FROM public.trackers WHERE event_id=_event AND name='The Thirteen Gates';
  IF _tracker IS NULL THEN RAISE EXCEPTION 'Thirteen Gates tracker not found'; END IF;
  SELECT current_turn INTO _turn FROM public.events WHERE id=_event;

  -- Before
  RAISE NOTICE 'BEFORE states: %', (SELECT states FROM public.trackers WHERE id=_tracker);
  FOR r IN SELECT state, count(*) n FROM public.tracker_items WHERE tracker_id=_tracker GROUP BY state ORDER BY state LOOP
    RAISE NOTICE 'BEFORE items: % x %', r.state, r.n;
  END LOOP;
  FOR r IN SELECT name, auto_check FROM public.victory_conditions WHERE event_id=_event ORDER BY sort_order LOOP
    RAISE NOTICE 'BEFORE condition "%": %', r.name, r.auto_check;
  END LOOP;

  CREATE TEMP TABLE _orig ON COMMIT DROP AS
    SELECT id, label, state FROM public.tracker_items WHERE tracker_id=_tracker;

  -- Step 1
  UPDATE public.tracker_items SET state = lower(trim(state)) WHERE tracker_id=_tracker;
  FOR r IN SELECT label, state FROM public.tracker_items WHERE tracker_id=_tracker AND state NOT IN ('sealed','open') LOOP
    RAISE NOTICE 'Moved % from "%" to sealed', r.label, r.state;
  END LOOP;
  UPDATE public.tracker_items SET state='sealed' WHERE tracker_id=_tracker AND state NOT IN ('sealed','open');

  -- Step 2
  UPDATE public.tracker_items SET state = CASE WHEN label='Gate I' THEN 'open' ELSE 'sealed' END
   WHERE tracker_id=_tracker;

  -- Step 3
  UPDATE public.trackers SET states = '[{"key":"sealed","label":"Sealed","colour":"#4A4A4A"},{"key":"open","label":"Open","colour":"#8B2635"}]'::jsonb
   WHERE id=_tracker;

  -- Step 4
  UPDATE public.victory_conditions SET auto_check = jsonb_set(auto_check,'{states}','["open"]')
   WHERE event_id=_event AND name='All Thirteen Open' AND auto_check->>'type'='tracker_state_count';
  UPDATE public.victory_conditions SET auto_check = jsonb_set(auto_check,'{states}','["sealed"]')
   WHERE event_id=_event AND name='All Thirteen Sealed' AND auto_check->>'type'='tracker_state_count';

  -- Step 5
  INSERT INTO public.tracker_log(event_id, tracker_id, item_id, turn, from_value, to_value, reason)
  SELECT _event, _tracker, i.id, _turn, o.state, i.state, 'State keys normalised to lowercase slugs'
    FROM public.tracker_items i JOIN _orig o ON o.id=i.id
   WHERE o.state IS DISTINCT FROM i.state;

  -- Step 6
  FOR r IN SELECT state, count(*) n FROM public.tracker_items WHERE tracker_id=_tracker GROUP BY state ORDER BY state LOOP
    RAISE NOTICE 'AFTER items: % x %', r.state, r.n;
  END LOOP;
  IF (SELECT count(*) FROM public.tracker_items WHERE tracker_id=_tracker AND state='open') <> 1
     OR (SELECT count(*) FROM public.tracker_items WHERE tracker_id=_tracker AND state='sealed') <> 12 THEN
    RAISE EXCEPTION 'Expected 12 sealed / 1 open';
  END IF;
  RAISE NOTICE 'AFTER states: %', (SELECT states FROM public.trackers WHERE id=_tracker);
  FOR r IN SELECT name, auto_check FROM public.victory_conditions WHERE event_id=_event AND auto_check->>'type'='tracker_state_count' LOOP
    RAISE NOTICE 'AFTER condition "%": %', r.name, r.auto_check;
  END LOOP;
END $$;