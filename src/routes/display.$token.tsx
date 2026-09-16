import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";

import { getDisplayFeed, type DisplayItem, type RevealItem } from "@/lib/display.functions";
import { DispatchBody } from "@/components/event/DispatchBody";

export const Route = createFileRoute("/display/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campaign Display — Massive Narrative" },
      {
        name: "description",
        content:
          "The big-screen campaign display: faction standings, dispatches and battle results as they happen.",
      },
      { property: "og:title", content: "Campaign Display — Massive Narrative" },
      {
        property: "og:description",
        content: "Live faction standings and dispatches for the gaming hall screen.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DisplayScreen,
  errorComponent: () => <Curtain text="Display unavailable" />,
  notFoundComponent: () => <Curtain text="Display unavailable" />,
});

const HOLD_MS = 14000;
const REVEAL_HOLD_MS = 9000;
const POLL_MS = 15000;

function Curtain({ text }: { text: string }) {
  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden bg-background">
      <p className="text-gothic text-5xl tracking-widest text-muted-foreground">{text}</p>
    </div>
  );
}

function DisplayScreen() {
  const { token } = Route.useParams();
  const fetchFeed = useServerFn(getDisplayFeed);
  const [activeToken, setActiveToken] = useState(token);

  const feed = useQuery({
    queryKey: ["display", activeToken],
    queryFn: () => fetchFeed({ data: { token: activeToken } }),
    refetchInterval: POLL_MS,
    // A dropped network keeps the last good frame on the wall instead of blanking it.
    retry: true,
    staleTime: 0,
    placeholderData: (previous) => previous,
  });

  const data = feed.data ?? null;
  const timeline = useMemo(() => data?.timeline ?? [], [data]);
  const reveal = data?.reveal ?? null;

  const [index, setIndex] = useState(0);
  const [live, setLive] = useState(false);
  const [revealIndex, setRevealIndex] = useState<number | null>(null);
  const [drift, setDrift] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const revealPlayed = useRef(false);

  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  // Keep the screen awake all weekend.
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    const request = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (wl?.request) sentinel = await wl.request("screen");
      } catch {
        /* wake lock is a nicety, never a requirement */
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  // Nudge the whole picture around slowly so nothing burns into the panel.
  useEffect(() => {
    const timer = setInterval(() => setDrift((d) => (d + 1) % 4), 90000);
    return () => clearInterval(timer);
  }, []);

  // Anything that appears after the first poll interrupts the replay.
  useEffect(() => {
    if (timeline.length === 0) return;
    const ids = new Set(timeline.map((item) => item.id));
    if (seen.current === null) {
      seen.current = ids;
      return;
    }
    const fresh = timeline.findIndex((item) => !seen.current!.has(item.id));
    seen.current = ids;
    if (fresh >= 0) {
      setIndex(fresh);
      setLive(true);
      const timer = setTimeout(() => setLive(false), HOLD_MS);
      return () => clearTimeout(timer);
    }
    return;
  }, [timeline]);

  // Sealed orders, once unsealed, take over the screen smallest first.
  useEffect(() => {
    if (!reveal || reveal.length === 0 || revealPlayed.current) return;
    revealPlayed.current = true;
    setRevealIndex(0);
  }, [reveal]);

  useEffect(() => {
    if (revealIndex === null || !reveal) return;
    const timer = setTimeout(() => {
      setRevealIndex(revealIndex + 1 >= reveal.length ? null : revealIndex + 1);
    }, REVEAL_HOLD_MS);
    return () => clearTimeout(timer);
  }, [revealIndex, reveal]);

  // Replay the campaign, one beat at a time.
  useEffect(() => {
    if (revealIndex !== null || live || timeline.length === 0) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % timeline.length), HOLD_MS);
    return () => clearTimeout(timer);
  }, [index, live, timeline.length, revealIndex]);

  // A finished campaign hands the screen on to the next one that is showing.
  useEffect(() => {
    if (!data || data.event.status !== "complete" || !data.next_token) return;
    if (revealIndex !== null) return;
    const cycle = Math.max(HOLD_MS * Math.max(1, timeline.length), 60000);
    const timer = setTimeout(() => {
      setActiveToken(data.next_token!);
      seen.current = null;
      revealPlayed.current = false;
      setIndex(0);
    }, cycle);
    return () => clearTimeout(timer);
  }, [data, timeline.length, revealIndex]);

  useEffect(() => {
    document.documentElement.classList.add("display-screen");
    return () => document.documentElement.classList.remove("display-screen");
  }, []);

  if (feed.isPending && !data) return <Curtain text="Establishing link…" />;
  if (!data) return <Curtain text="Display unavailable" />;

  const item = timeline[index];
  const top = data.factions[0]?.total ?? 0;
  const offsets = ["0px 0px", "6px 4px", "-4px 8px", "8px -6px"];

  return (
    <div className="flex h-screen w-screen cursor-none flex-col overflow-hidden bg-background">
      <div
        className="flex min-h-0 flex-1 flex-col"
        style={{
          padding: offsets[drift],
          transition: reduceMotion ? "none" : "padding 4s linear",
        }}
      >
        <header className="flex items-baseline justify-between gap-8 px-10 pt-8">
          <h1 className="text-gothic text-5xl tracking-wide text-foreground xl:text-6xl">
            {data.event.name}
          </h1>
          <p className="text-gothic text-4xl text-accent xl:text-5xl">
            {data.event.status === "complete" ? "Campaign closed" : `Turn ${data.event.current_turn}`}
          </p>
        </header>

        <main className="flex min-h-0 flex-1 items-stretch gap-10 px-10 py-8">
          <section className="flex min-h-0 flex-[3] flex-col justify-center">
            {revealIndex !== null && reveal ? (
              <RevealStage item={reveal[revealIndex]!} reduceMotion={reduceMotion} />
            ) : item ? (
              <Stage item={item} live={live} reduceMotion={reduceMotion} />
            ) : (
              <p className="text-gothic text-4xl text-muted-foreground">
                Awaiting the first dispatch…
              </p>
            )}
          </section>

          <aside className="flex w-[26rem] shrink-0 flex-col justify-center gap-4 border-l border-border pl-10">
            <h2 className="text-gothic text-3xl tracking-widest text-muted-foreground">
              Standings
            </h2>
            <ul className="space-y-4">
              {data.factions.map((faction) => (
                <li key={faction.id}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-3xl text-foreground">{faction.name}</span>
                    <span className="text-gothic text-4xl text-accent">{faction.total}</span>
                  </div>
                  <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round((faction.total / Math.max(1, top)) * 100)}%`,
                        backgroundColor: faction.colour,
                        transition: reduceMotion ? "none" : "width 1.2s ease-out",
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </main>

        <footer className="border-t border-border px-10 py-5">
          <p className="text-gothic truncate text-2xl tracking-widest text-muted-foreground">
            {data.active_effects.length === 0
              ? "No standing orders in play"
              : data.active_effects.map((effect) => effect.title).join("   ·   ")}
          </p>
        </footer>
      </div>
    </div>
  );
}

function Stage({
  item,
  live,
  reduceMotion,
}: {
  item: DisplayItem;
  live: boolean;
  reduceMotion: boolean;
}) {
  return (
    <div
      key={item.id}
      className={reduceMotion ? "" : "display-in"}
      style={{ animationDuration: reduceMotion ? "0s" : undefined }}
    >
      {live && (
        <p className="text-gothic text-2xl tracking-[0.4em] text-accent">Incoming transmission</p>
      )}

      {item.kind === "dispatch" && (
        <div className="flex items-start gap-10">
          {item.hero?.url && (item.hero.kind === "image" || item.hero.kind === "gif") && (
            <img
              src={item.hero.url}
              alt={item.hero.alt_text ?? item.title ?? "Dispatch image"}
              className="max-h-[46vh] w-[38%] rounded-lg border border-border object-cover"
            />
          )}
          {item.hero && !item.hero.url && (
            <div className="dispatch w-[38%] rounded-lg border border-border p-6 text-2xl text-muted-foreground">
              {item.hero.alt_text ?? item.hero.caption ?? "[image to come]"}
            </div>
          )}
          <div className="min-w-0 flex-1">
            {item.sender && (
              <p
                className="text-gothic text-3xl tracking-widest"
                style={{ color: item.sender.accent_colour }}
              >
                {item.sender.name}
                {item.sender.title ? ` — ${item.sender.title}` : ""}
              </p>
            )}
            <h2 className="mt-2 text-5xl text-foreground xl:text-6xl">{item.title}</h2>
            {item.reveal_mode !== "media_only" && item.body && (
              <DispatchBody
                text={item.body.slice(0, 900)}
                className="mt-6 text-3xl leading-relaxed text-muted-foreground"
              />
            )}
          </div>
        </div>
      )}

      {item.kind === "score" && (
        <div>
          <p className="text-gothic text-2xl tracking-[0.4em] text-muted-foreground">
            Turn {item.turn} · Honours
          </p>
          <p
            className="text-gothic mt-4 text-6xl"
            style={{ color: item.faction_colour ?? undefined }}
          >
            {item.faction ?? "—"}
          </p>
          <p className="text-gothic mt-2 text-8xl text-accent">+{item.points}</p>
          <p
            className={
              item.sealed
                ? "text-gothic mt-4 text-4xl tracking-[0.4em] text-muted-foreground"
                : "mt-4 text-4xl text-muted-foreground"
            }
          >
            {item.sealed ? "SEALED ORDERS" : (item.reason ?? "")}
          </p>
          {!item.sealed && item.player && (
            <p className="mt-2 text-3xl text-muted-foreground/80">{item.player}</p>
          )}
        </div>
      )}

      {item.kind === "effect" && (
        <div>
          <p className="text-gothic text-2xl tracking-[0.4em] text-accent capitalize">
            {String(item.category ?? "").replace("_", " ")} · turn {item.turn}
          </p>
          <h2 className="mt-3 text-6xl text-foreground">{item.title}</h2>
          {item.body && (
            <p className="dispatch mt-6 text-3xl leading-relaxed text-muted-foreground">
              {item.body.slice(0, 700)}
            </p>
          )}
        </div>
      )}

      {item.kind === "match" && (
        <div>
          <p className="text-gothic text-2xl tracking-[0.4em] text-muted-foreground">
            {item.system ?? "Battle"} · resolved
          </p>
          <h2 className="mt-3 text-6xl text-foreground">{item.title}</h2>
          {item.mission && <p className="mt-2 text-3xl text-muted-foreground">{item.mission}</p>}
          <ul className="mt-6 space-y-3">
            {(item.participants ?? []).map((participant, i) => (
              <li key={i} className="flex items-baseline gap-5 text-3xl">
                <span
                  className="text-gothic"
                  style={{ color: participant.faction_colour ?? undefined }}
                >
                  {participant.player}
                </span>
                <span className="text-muted-foreground capitalize">{participant.role}</span>
                <span className="text-accent capitalize">{participant.outcome ?? ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RevealStage({ item, reduceMotion }: { item: RevealItem; reduceMotion: boolean }) {
  return (
    <div key={item.score_event_id} className={reduceMotion ? "" : "display-in"}>
      <p className="text-gothic text-3xl tracking-[0.5em] text-accent">Sealed orders unsealed</p>
      <h2 className="mt-4 text-6xl text-foreground xl:text-7xl">{item.title}</h2>
      {item.body && (
        <p className="dispatch mt-6 text-3xl leading-relaxed text-muted-foreground">
          {item.body.slice(0, 600)}
        </p>
      )}
      <p className="mt-8 text-4xl" style={{ color: item.faction_colour ?? undefined }}>
        {item.player ?? "Unknown agent"} · {item.faction ?? "—"}
      </p>
      <p className="text-gothic mt-2 text-8xl text-accent">+{item.points}</p>
    </div>
  );
}
