-- Sender identities for dispatches
CREATE TABLE public.senders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  title text,
  avatar_media_id uuid,
  accent_colour text NOT NULL DEFAULT '#c9a227',
  faction_id uuid REFERENCES public.factions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Uploaded media
CREATE TABLE public.media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  uploaded_by uuid,
  storage_path text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image','gif','video','audio')),
  mime_type text,
  width integer,
  height integer,
  duration_ms integer,
  file_size integer,
  caption text,
  alt_text text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.senders
  ADD CONSTRAINT senders_avatar_media_fk
  FOREIGN KEY (avatar_media_id) REFERENCES public.media(id) ON DELETE SET NULL;

-- Ordered attachments on a dispatch
CREATE TABLE public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES public.media(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, media_id)
);

CREATE INDEX post_media_post_idx ON public.post_media(post_id, position);
CREATE INDEX media_event_idx ON public.media(event_id);
CREATE INDEX senders_event_idx ON public.senders(event_id);

-- Dispatches can be attributed to a sender
ALTER TABLE public.posts
  ADD COLUMN sender_id uuid REFERENCES public.senders(id) ON DELETE SET NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.senders TO authenticated;
GRANT ALL ON public.senders TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.media TO authenticated;
GRANT ALL ON public.media TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_media TO authenticated;
GRANT ALL ON public.post_media TO service_role;

ALTER TABLE public.senders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage senders" ON public.senders
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_event_staff(event_id))
  WITH CHECK (public.is_admin() OR public.is_event_staff(event_id));

CREATE POLICY "Players read senders in their event" ON public.senders
  FOR SELECT TO authenticated
  USING (event_id = public.my_player_event_id());

CREATE POLICY "Staff manage media" ON public.media
  FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_event_staff(event_id))
  WITH CHECK (public.is_admin() OR public.is_event_staff(event_id));

CREATE POLICY "Players read media in their event" ON public.media
  FOR SELECT TO authenticated
  USING (event_id = public.my_player_event_id());

CREATE POLICY "Staff manage post media" ON public.post_media
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND (public.is_admin() OR public.is_event_staff(p.event_id))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND (public.is_admin() OR public.is_event_staff(p.event_id))
  ));

CREATE POLICY "Players read attachments on visible dispatches" ON public.post_media
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.posts p WHERE p.id = post_media.post_id
  ));
