import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Shield, Swords } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { claimPlayerCode } from "@/lib/player.functions";
import { normaliseCode } from "@/lib/codes";
import { uploadMedia } from "@/components/event/media";
import { IntroOverlay } from "@/components/IntroOverlay";
import introImage from "@/assets/player-intro.jpg";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INTRO_KEY = "mn-intro-played";
const TITLE_KEY = "mn-title-card-played";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Massive Narrative — Enter the Campaign" },
      {
        name: "description",
        content:
          "Players enter a six-character code to see their faction and matches. Staff sign in to run the campaign.",
      },
      { property: "og:title", content: "Massive Narrative — Enter the Campaign" },
      {
        property: "og:description",
        content: "Players enter a six-character code. Staff sign in to run the campaign.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "preload", as: "image", href: introImage }],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const claim = useServerFn(claimPlayerCode);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [eventId, setEventId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [intro, setIntro] = useState(false);
  const [titleCard, setTitleCard] = useState<{ name: string; next: () => void } | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (sessionStorage.getItem(INTRO_KEY)) return;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled || data.session) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        sessionStorage.setItem(INTRO_KEY, "1");
        setIntro(true);
      };
      img.onerror = () => codeRef.current?.focus();
      img.src = introImage;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Shows the event title card once per session, then runs `next`. */
  async function withTitleCard(evId: string | null | undefined, next: () => void) {
    if (!evId || sessionStorage.getItem(TITLE_KEY)) return next();
    const { data } = await supabase.from("events").select("name").eq("id", evId).maybeSingle();
    if (!data?.name) return next();
    sessionStorage.setItem(TITLE_KEY, "1");
    setTitleCard({ name: data.name, next });
  }


  async function handlePlayerLogin(e: React.FormEvent) {
    e.preventDefault();
    const clean = normaliseCode(code);
    if (clean.length !== 6) {
      toast.error("Enter all six characters of your code.");
      return;
    }
    setBusy(true);
    try {
      const { error: anonError } = await supabase.auth.signInAnonymously();
      if (anonError) throw new Error(anonError.message);

      const result = await claim({ data: { code: clean } });
      if (!result.ok) {
        await supabase.auth.signOut();
        toast.error("That code isn't recognised. Check it with your organiser.");
        return;
      }

      const { data: userData } = await supabase.auth.getUser();
      const { data: player } = await supabase
        .from("players")
        .select("event_id, avatar_media_id")
        .eq("auth_user_id", userData.user?.id ?? "")
        .maybeSingle();

      // Portrait stays with the code; only ask again if none is set (or the DM reset it).
      if (player?.event_id && !player.avatar_media_id) {
        setEventId(player.event_id);
        return;
      }
      await withTitleCard(player?.event_id, () => navigate({ to: "/play" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  function choosePicture(next: File | null) {
    setFile(next);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return next ? URL.createObjectURL(next) : null;
    });
  }

  async function handlePortrait() {
    if (!file || !eventId) {
      navigate({ to: "/play" });
      return;
    }
    setBusy(true);
    try {
      const media = await uploadMedia(eventId, file, "Warlord portrait");
      const { error } = await supabase.rpc("set_my_portrait", { _media_id: media.id });
      if (error) throw error;
      await withTitleCard(eventId, () => navigate({ to: "/play" }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That picture could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const overlay = (
    <>
      {intro && (
        <IntroOverlay
          image={introImage}
          hold={1600}
          fade={900}
          onDone={() => {
            setIntro(false);
            const focus = () => { console.log("f", document.activeElement?.tagName); codeRef.current?.focus(); console.log("f2", document.activeElement?.id); };
            setTimeout(focus, 30);
            setTimeout(focus, 300);
          }}
        />
      )}
      {titleCard && (
        <IntroOverlay
          title={titleCard.name}
          hold={1200}
          fade={600}
          onDone={() => {
            const next = titleCard.next;
            setTitleCard(null);
            next();
          }}
        />
      )}
    </>
  );

  if (eventId) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-8 px-5 py-14">
        <header className="text-center">
          <p className="text-gothic text-sm text-accent">Muster Roll</p>
          <h1 className="mt-2 text-3xl text-foreground">Show us your Warlord</h1>
          <p className="mt-3 text-base text-muted-foreground">
            Add a photo of your warlord model — it appears on your campaign page. You can skip this
            and add one later.
          </p>
        </header>

        <section className="panel space-y-5 p-6">
          <div className="flex items-center gap-4">
            <span className="size-24 shrink-0 overflow-hidden rounded-full border-2 border-border bg-muted">
              {preview && (
                <img src={preview} alt="Your warlord" className="size-full object-cover" />
              )}
            </span>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="warlord" className="text-base">
                Warlord picture
              </Label>
              <Input
                id="warlord"
                type="file"
                accept="image/*"
                className="h-13 text-base"
                onChange={(e) => choosePicture(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          <Button
            size="lg"
            className="h-14 w-full text-lg"
            disabled={busy || !file}
            onClick={handlePortrait}
          >
            {busy ? "Saving…" : "Save and enter"}
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="h-13 w-full text-base"
            disabled={busy}
            onClick={() => withTitleCard(eventId, () => navigate({ to: "/play" }))}
          >
            Skip for now
          </Button>
        </section>
        {overlay}
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-10 px-5 py-14">
      <header className="text-center">
        <p className="text-gothic text-sm text-accent">Campaign Command</p>
        <h1 className="mt-2 text-4xl leading-tight text-foreground sm:text-5xl">
          Massive Narrative
        </h1>
        <p className="mt-3 text-base text-muted-foreground">
          The war is long. Your part in it starts here.
        </p>
      </header>

      <section className="panel p-6">
        <h2 className="flex items-center gap-2 text-xl text-foreground">
          <Swords className="size-6 text-primary" aria-hidden />
          Player — enter your code
        </h2>
        <form onSubmit={handlePlayerLogin} className="mt-5 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code" className="text-base">
              Six-character code
            </Label>
            <Input
              id="code"
              ref={codeRef}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC234"
              value={code}
              onChange={(e) => setCode(normaliseCode(e.target.value))}
              className="code-slab h-16 text-center text-3xl"
            />
          </div>
          <Button type="submit" size="lg" className="h-14 w-full text-lg" disabled={busy}>
            {busy ? "Mustering…" : "Enter the campaign"}
          </Button>
        </form>
      </section>


      <section className="panel p-6">
        <h2 className="flex items-center gap-2 text-xl text-foreground">
          <Shield className="size-6 text-accent" aria-hidden />
          Staff login
        </h2>
        <p className="mt-2 text-muted-foreground">
          Admins and DMs sign in with an email and password.
        </p>
        <Button
          variant="outline"
          size="lg"
          className="mt-4 h-14 w-full text-lg"
          onClick={() => navigate({ to: "/auth" })}
        >
          Staff login
        </Button>
      </section>
      {overlay}
    </main>
  );
}
