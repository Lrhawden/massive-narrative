import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { DisplayFeed, DisplayItem, DisplayOutcome, DisplayTracker, RevealItem } from "@/lib/display-feed.types";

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
  // Never a dialog, never a button: a dead screen just says so and reloads itself.
  errorComponent: () => <Curtain text="Restoring link…" reload />,
  notFoundComponent: () => <Curtain text="Display unavailable" />,
});

const PAGE_MS = 14000;
const MOMENT_MS = 10000;

const REVEAL_HOLD_MS = 9000;
const POLL_MS = 15000;
const WATCHDOG_MS = 90000;
const RESULT_HOLD_MS = 20000;
const RELOAD_AFTER_MS = 6 * 60 * 60 * 1000;
// Media links are time-limited. Hold on to the same link for 90 minutes so a
// playing clip is never cut off mid-frame, then take the fresher one before the
// old link can lapse — a screen left running overnight never goes blank.
const MEDIA_LINK_TTL_MS = 90 * 60 * 1000;
const mediaLinks = new Map<string, { url: string; at: number }>();

async function fetchDisplayFeed(token: string): Promise<DisplayFeed> {
  const response = await fetch("/api/public/display-feed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Display feed unavailable");
  return (await response.json()) as DisplayFeed;
}

/** Keeps each item's media link steady between polls so playback isn't restarted. */
function stabiliseLinks(timeline: DisplayItem[]) {
  const now = Date.now();
  for (const item of timeline) {
    const all = mediaEntriesFor(item);
    for (const entry of all) {
      if (!entry?.id || !entry.url) continue;
      const held = mediaLinks.get(entry.id);
      if (held && now - held.at < MEDIA_LINK_TTL_MS) {
        entry.url = held.url;
      } else {
        mediaLinks.set(entry.id, { url: entry.url, at: now });
      }
    }
  }
  return timeline;
}

function mediaEntriesFor(item: DisplayItem): NonNullable<DisplayItem["hero"]>[] {
  const media = [item.hero, item.sender?.avatar, ...(item.media ?? [])].filter(
    (entry): entry is NonNullable<DisplayItem["hero"]> => Boolean(entry),
  );
  for (const column of item.columns ?? []) {
    if (column.item) media.push(...mediaEntriesFor(column.item));
  }
  return media;
}

/**
 * Current state of the board: a persistent band, not a timeline slot. Anything
 * that moved since the last poll glows briefly so people looking up see it.
 * With no trackers in play it renders nothing and the layout closes up.
 */
function TrackerBand({
  trackers,
  reduceMotion,
}: {
  trackers: DisplayTracker[] | undefined;
  reduceMotion: boolean;
}) {
  const previous = useRef<Map<string, string>>(new Map());
  const [moved, setMoved] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!trackers) return;
    const now = new Map<string, string>();
    for (const tracker of trackers) {
      if (tracker.kind === "counter") {
        now.set(`${tracker.id}:global`, String(tracker.global_value ?? ""));
        for (const row of tracker.values) {
          now.set(`${tracker.id}:${row.faction_id}`, String(row.value));
        }
      }
      for (const item of tracker.items) {
        now.set(item.id, `${item.hidden ? "?" : item.state}`);
      }
    }
    const changed = new Set<string>();
    if (previous.current.size > 0) {
      for (const [key, value] of now) {
        if (previous.current.get(key) !== value) changed.add(key);
      }
    }
    previous.current = now;
    if (changed.size === 0) return;
    setMoved(changed);
    const timer = setTimeout(() => setMoved(new Set()), 6000);
    return () => clearTimeout(timer);
  }, [trackers]);

  if (!trackers || trackers.length === 0) return null;

  const glow = (key: string) =>
    moved.has(key) && !reduceMotion
      ? { boxShadow: "0 0 0 3px var(--accent)", transition: "box-shadow 1s ease-out" }
      : { transition: reduceMotion ? "none" : "box-shadow 2s ease-out" };

  return (
    <section className="flex shrink-0 flex-wrap items-stretch gap-8 border-b border-border px-10 py-5">
      {trackers.map((tracker) => (
        <div key={tracker.id} className="min-w-[18rem] flex-1">
          <h2 className="text-gothic text-2xl tracking-widest text-muted-foreground">
            {tracker.name}
          </h2>
          {tracker.kind === "counter" ? (
            <ul className="mt-2 space-y-2">
              {(tracker.scope === "global"
                ? [
                    {
                      faction_id: "global",
                      faction: "Campaign",
                      colour: "#C89B4A",
                      value: tracker.global_value ?? 0,
                    },
                  ]
                : tracker.values
              ).map((row) => (
                <li
                  key={row.faction_id}
                  className="rounded-md px-1"
                  style={glow(`${tracker.id}:${row.faction_id}`)}
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-2xl text-foreground">{row.faction}</span>
                    <span className="text-gothic text-3xl text-accent">
                      {row.value}
                      {tracker.target != null && ` / ${tracker.target}`}
                    </span>
                  </div>
                  <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (row.value /
                              Math.max(1, tracker.target ?? 0, ...tracker.values.map((v) => v.value))) *
                              100,
                          ),
                        )}%`,
                        backgroundColor: row.colour,
                        transition: reduceMotion ? "none" : "width 1.2s ease-out",
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {tracker.items.map((item) => {
                const colour =
                  (tracker.states ?? []).find((state) => state.key === item.state)?.colour ??
                  "#3A3A3A";
                return (
                  <li
                    key={item.id}
                    className="rounded-md px-3 py-2 text-xl"
                    style={{
                      backgroundColor: item.hidden ? "#1C1C1C" : colour,
                      color: item.hidden ? "transparent" : "#0B0B0B",
                      minWidth: "6rem",
                      ...glow(item.id),
                    }}
                  >
                    {item.hidden ? "—" : item.label}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
    </section>
  );
}

function Curtain({
  text,
  sub,
  reload = false,
}: {
  text: string;
  sub?: string;
  reload?: boolean;
}) {
  useEffect(() => {
    if (!reload) return;
    const timer = setTimeout(() => window.location.reload(), 5000);
    return () => clearTimeout(timer);
  }, [reload]);

  return (
    <div className="flex h-screen w-screen cursor-none flex-col items-center justify-center gap-4 overflow-hidden bg-background">
      <p className="text-gothic text-5xl tracking-widest text-muted-foreground">{text}</p>
      {sub && <p className="text-2xl text-muted-foreground/70">{sub}</p>}
    </div>
  );
}

function DisplayScreen() {
  const { token } = Route.useParams();
  const [activeToken, setActiveToken] = useState(token);

  const feed = useQuery({
    queryKey: ["display", activeToken],
    queryFn: () => fetchDisplayFeed(activeToken),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    // Keep trying for ever, backing off, and keep the last good frame on screen.
    retry: Infinity,
    retryDelay: (attempt) => Math.min(30000, 1000 * 2 ** attempt),
    placeholderData: (previous) => previous,
  });

  const lastGood = useRef<NonNullable<typeof feed.data> | null>(null);
  if (feed.data) lastGood.current = feed.data;
  const data = feed.data ?? lastGood.current;

  // A pinned photograph comes round twice in a loop, so the shots worth seeing
  // land in front of more people.
  const timeline = useMemo(() => {
    const items = stabiliseLinks((data?.timeline ?? []).filter(isRenderable));
    const grouped = groupFactionDispatches(items, data?.factions ?? []);
    const pinned = grouped.filter((item) => item.kind === "moment" && item.pinned);
    return pinned.length > 0 ? [...grouped, ...pinned] : grouped;
  }, [data]);

  const reveal = data?.reveal ?? null;

  // A declared result takes the whole screen for twenty seconds, then the loop
  // carries on so the dispatches it fired come round.
  const outcome = data?.event.outcome ?? null;
  const resultStart = useRef<{ id: string; at: number } | null>(null);
  if (!outcome) resultStart.current = null;
  else if (resultStart.current?.id !== outcome.id) {
    resultStart.current = { id: outcome.id, at: Date.now() };
  }
  const [resultTick, setResultTick] = useState(0);
  useEffect(() => {
    if (!outcome) return;
    const timer = setTimeout(() => setResultTick((n) => n + 1), RESULT_HOLD_MS);
    return () => clearTimeout(timer);
  }, [outcome?.id]);
  const holdingResult =
    Boolean(outcome && resultStart.current && Date.now() - resultStart.current.at < RESULT_HOLD_MS) ||
    resultTick < 0;

  const [index, setIndex] = useState(0);
  const [live, setLive] = useState(false);
  const [revealIndex, setRevealIndex] = useState<number | null>(null);
  const [drift, setDrift] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const revealPlayed = useRef(false);
  const lastAdvance = useRef(Date.now());

  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  const advance = useCallback(() => {
    lastAdvance.current = Date.now();
    setLive(false);
    setIndex((i) => (timeline.length === 0 ? 0 : (i + 1) % timeline.length));
  }, [timeline.length]);

  // Watchdog: a stuck item, a failed media load, anything — the loop moves on.
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - lastAdvance.current > WATCHDOG_MS) advance();
    }, 5000);
    return () => clearInterval(timer);
  }, [advance]);

  // A broken screen fixes itself rather than sitting there all weekend.
  useEffect(() => {
    const recover = () => {
      window.setTimeout(() => window.location.reload(), 5000);
    };
    const onError = () => recover();
    const onRejection = () => recover();
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    const refresh = setTimeout(() => window.location.reload(), RELOAD_AFTER_MS);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      clearTimeout(refresh);
    };
  }, []);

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
      lastAdvance.current = Date.now();
      setIndex(fresh);
      setLive(true);
    }
  }, [timeline]);

  // Sealed orders, once unsealed, take over the screen smallest first.
  useEffect(() => {
    if (!reveal || reveal.length === 0 || revealPlayed.current) return;
    revealPlayed.current = true;
    lastAdvance.current = Date.now();
    setRevealIndex(0);
  }, [reveal]);

  useEffect(() => {
    if (revealIndex === null || !reveal) return;
    const timer = setTimeout(() => {
      lastAdvance.current = Date.now();
      setRevealIndex(revealIndex + 1 >= reveal.length ? null : revealIndex + 1);
    }, REVEAL_HOLD_MS);
    return () => clearTimeout(timer);
  }, [revealIndex, reveal]);

  // A finished campaign hands the screen on to the next one that is showing.
  useEffect(() => {
    if (!data || data.event.status !== "complete" || !data.next_token) return;
    if (revealIndex !== null) return;
    const cycle = Math.max(PAGE_MS * Math.max(1, timeline.length), 60000);
    const timer = setTimeout(() => {
      setActiveToken(data.next_token!);
      seen.current = null;
      revealPlayed.current = false;
      lastAdvance.current = Date.now();
      setIndex(0);
    }, cycle);
    return () => clearTimeout(timer);
  }, [data, timeline.length, revealIndex]);

  useEffect(() => {
    document.documentElement.classList.add("display-screen");
    return () => document.documentElement.classList.remove("display-screen");
  }, []);

  if (!data) {
    return <Curtain text="Establishing link…" />;
  }

  if (outcome && holdingResult) {
    return <ResultCard outcome={outcome} eventName={data.event.name} />;
  }


  const item = timeline.length > 0 ? timeline[index % timeline.length] : undefined;
  const top = data.factions[0]?.total ?? 0;
  const offsets = ["0px", "6px 4px", "4px 8px", "8px 2px"];

  return (
    <div className="flex h-screen w-screen cursor-none flex-col overflow-hidden bg-background">
      <div
        className="flex min-h-0 flex-1 flex-col"
        style={{
          padding: offsets[drift],
          transition: reduceMotion ? "none" : "padding 4s linear",
        }}
      >
        <header className="flex shrink-0 items-baseline justify-between gap-8 px-10 pt-8">
          <h1 className="text-gothic text-5xl tracking-wide text-foreground xl:text-6xl">
            {data.event.name}
          </h1>
          <p className="text-gothic text-4xl text-accent xl:text-5xl">
            {outcome
              ? "Campaign closed"
              : data.event.final_turn !== null && data.event.final_turn !== undefined
                ? `Turn ${data.event.current_turn} · FINAL TURN`
                : `Turn ${data.event.current_turn}`}
          </p>
        </header>

        <TrackerBand trackers={data.trackers} reduceMotion={reduceMotion} />

        <main className="flex min-h-0 flex-1 items-stretch gap-10 px-10 py-8">
          <section className="relative flex min-h-0 flex-[3] flex-col">
            {revealIndex !== null && reveal?.[revealIndex] ? (
              <RevealStage item={reveal[revealIndex]!} reduceMotion={reduceMotion} />
            ) : item ? (
              <Stage
                key={`${index}-${item.id}`}

                item={item}
                index={index}
                live={live}
                reduceMotion={reduceMotion}
                onDone={advance}
              />
            ) : (
              <div className="flex flex-1 items-center">
                <p className="text-gothic text-4xl text-muted-foreground">
                  Awaiting the first dispatch…
                </p>
              </div>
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

        <footer className="shrink-0 border-t border-border px-10 py-5">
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

/**
 * The one piece of media the stage fills itself with. A moving clip always wins
 * over a still, whether it was set as the hero or simply attached, so uploaded
 * video plays on the big screen instead of sitting unseen behind a photo.
 */
function stageMediaFor(item: DisplayItem) {
  if (item.kind === "moment") return item.hero ?? null;
  if (item.kind !== "dispatch") return null;
  const attachments = item.media ?? [];
  if (item.hero?.kind === "video") return item.hero;
  const clip = attachments.find((entry) => entry.kind === "video");
  if (clip) return clip;
  if (item.hero) return item.hero;
  return attachments.find((entry) => entry.kind === "image" || entry.kind === "gif") ?? null;
}

/**
 * A still to stand in for a clip a screen refuses to decode, so the stage keeps
 * a picture rather than dropping to bare text.
 */
function stillMediaFor(item: DisplayItem, chosen: DisplayItem["hero"] | null) {
  if (item.kind !== "dispatch") return null;
  const candidates = [item.hero, ...(item.media ?? [])];
  return (
    candidates.find(
      (entry) =>
        entry && entry !== chosen && (entry.kind === "image" || entry.kind === "gif") && entry.url,
    ) ?? null
  );
}

/** Items with nothing to show are skipped rather than held on a blank stage. */
function isRenderable(item: DisplayItem) {
  if (item.kind === "dispatch") return Boolean(item.title || item.body || stageMediaFor(item));
  if (item.kind === "dispatch_split") return (item.columns ?? []).some((column) => column.item);
  if (item.kind === "score") return typeof item.points === "number";
  if (item.kind === "effect") return Boolean(item.title);
  if (item.kind === "match") return Boolean(item.title);
  if (item.kind === "moment") return Boolean(item.hero?.url);
  return false;
}

function isFactionDispatch(item: DisplayItem) {
  return item.kind === "dispatch" && item.target_type === "faction" && Boolean(item.target_faction_id);
}

function groupFactionDispatches(
  items: DisplayItem[],
  factions: { id: string; name: string; colour: string; sort_order?: number }[],
) {
  const groups = new Map<string, { first: number; items: DisplayItem[] }>();

  items.forEach((item, index) => {
    if (!isFactionDispatch(item)) return;
    const key = item.turn == null ? `dispatch-${item.id}` : `turn-${item.turn}`;
    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { first: index, items: [item] });
  });

  if (groups.size === 0) return items;

  const output: DisplayItem[] = [];
  items.forEach((item, index) => {
    if (!isFactionDispatch(item)) {
      output.push(item);
      return;
    }

    const key = item.turn == null ? `dispatch-${item.id}` : `turn-${item.turn}`;
    const group = groups.get(key);
    if (!group || group.first !== index) return;

    const presentFactions = group.items
      .filter((entry) => entry.target_faction_id)
      .map((entry, fallbackOrder) => ({
        id: entry.target_faction_id ?? entry.id,
        name: entry.faction ?? "Faction",
        colour: entry.faction_colour ?? "var(--accent)",
        sort_order: entry.faction_sort_order ?? fallbackOrder,
      }));
    const orderedFactions = (factions.length > 0 ? [...factions] : presentFactions).sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name),
    );

    output.push({
      kind: "dispatch_split",
      id: `split-${key}-${group.items.map((entry) => entry.id).join("-")}`,
      turn: group.items[0]?.turn ?? null,
      sent_at: group.items[0]?.sent_at ?? null,
      columns: orderedFactions.map((faction, fallbackOrder) => ({
        target_faction_id: faction.id,
        faction: faction.name,
        faction_colour: faction.colour,
        faction_sort_order: faction.sort_order ?? fallbackOrder,
        item: mergeFactionEntries(
          group.items.filter((entry) => entry.target_faction_id === faction.id),
        ),
      })),
    });
  });

  return output;
}

function mergeFactionEntries(entries: DisplayItem[]) {
  if (entries.length === 0) return null;
  if (entries.length === 1) return entries[0] ?? null;
  const first = entries[0];
  if (!first) return null;
  return {
    ...first,
    id: entries.map((entry) => entry.id).join(":"),
    title: entries.map((entry) => entry.title).filter(Boolean).join(" / "),
    body: entries
      .map((entry) => [entry.title, entry.body].filter(Boolean).join("\n"))
      .filter(Boolean)
      .join("\n\n"),
    hero: entries.find((entry) => stageMediaFor(entry))?.hero ?? first.hero ?? null,
    media: entries.flatMap((entry) => entry.media ?? []),
  } satisfies DisplayItem;
}


/* ------------------------------------------------------------------ stage */

function Stage({
  item,
  index,
  live,
  reduceMotion,
  onDone,
}: {
  item: DisplayItem;
  index: number;
  live: boolean;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  if (item.kind === "dispatch_split") {
    return (
      <SplitStage item={item} index={index} live={live} reduceMotion={reduceMotion} onDone={onDone} />
    );
  }

  const body = bodyTextFor(item);
  const hero = stageMediaFor(item);
  const still = stillMediaFor(item, hero);

  // A photograph from the table: the picture fills the stage and the caption
  // sits large across the lower third, nothing else competing with it.
  if (item.kind === "moment") {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
        {hero && (
          <HeroLayer media={hero} fallback={null} index={index} reduceMotion={reduceMotion} />
        )}
        <div className="relative flex min-h-0 flex-1 flex-col justify-end bg-gradient-to-t from-background via-background/60 to-transparent p-8">
          {live && (
            <p className="text-gothic shrink-0 text-2xl tracking-[0.4em] text-accent">
              Just photographed
            </p>
          )}
          {item.body && (
            <p className="mt-3 shrink-0 text-5xl leading-tight text-foreground xl:text-6xl">
              {item.body}
            </p>
          )}
          <p className="text-gothic mt-4 shrink-0 text-2xl tracking-[0.4em] text-muted-foreground capitalize">
            Turn {item.turn}
            {item.category ? ` · ${item.category}` : ""}
            {item.faction ? ` · ${item.faction}` : ""}
          </p>
        </div>
        <Dwell ms={MOMENT_MS} onDone={onDone} />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
      {hero && (
        <HeroLayer
          media={hero}
          fallback={still}
          index={index}
          reduceMotion={reduceMotion}
        />
      )}

      <div
        className={`relative flex min-h-0 flex-1 flex-col ${
          hero ? "justify-end bg-gradient-to-t from-background via-background/85 to-transparent p-8" : "justify-center"
        }`}
      >
        {live && (
          <p className="text-gothic shrink-0 text-2xl tracking-[0.4em] text-accent">
            Incoming transmission
          </p>
        )}

        <Heading item={item} />

        {body ? (
          <BodyPages
            text={body}
            reduceMotion={reduceMotion}
            onDone={onDone}
            className="mt-5 min-h-0 flex-1"
          />
        ) : (
          <Dwell ms={PAGE_MS} onDone={onDone} />
        )}

        <Trailer item={item} />
      </div>
    </div>
  );
}


function SplitStage({
  item,
  index,
  live,
  reduceMotion,
  onDone,
}: {
  item: DisplayItem;
  index: number;
  live: boolean;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  const columns = item.columns ?? [];
  const dwell = splitDwellMs(item);
  return (
    <div className={`relative flex min-h-0 flex-1 flex-col ${reduceMotion ? "" : "display-in"}`}>
      <div className="mb-4 flex shrink-0 items-baseline justify-between gap-6">
        <div>
          {live && (
            <p className="text-gothic text-2xl tracking-[0.4em] text-accent">
              Incoming transmissions
            </p>
          )}
          <h2 className="text-gothic text-4xl tracking-widest text-muted-foreground">
            Command channels · turn {item.turn ?? "—"}
          </h2>
        </div>
      </div>

      <div
        className="grid min-h-0 flex-1 gap-5"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }}
      >
        {columns.map((column, columnIndex) => (
          <FactionTransmissionColumn
            key={column.target_faction_id}
            column={column}
            index={index + columnIndex}
            reduceMotion={reduceMotion}
          />
        ))}
      </div>

      <Dwell ms={dwell} onDone={onDone} />
    </div>
  );
}

function FactionTransmissionColumn({
  column,
  index,
  reduceMotion,
}: {
  column: NonNullable<DisplayItem["columns"]>[number];
  index: number;
  reduceMotion: boolean;
}) {
  const entry = column.item;
  const hero = entry ? stageMediaFor(entry) : null;
  const still = entry ? stillMediaFor(entry, hero) : null;
  const body = entry ? bodyTextFor(entry) : null;

  return (
    <article className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card/70">
      <div className="h-2 shrink-0" style={{ backgroundColor: column.faction_colour }} />
      {entry ? (
        <>
          <div className="flex shrink-0 items-center gap-3 border-b border-border p-4">
            <span
              className="size-12 shrink-0 overflow-hidden rounded-full border-2 bg-muted"
              style={{ borderColor: entry.sender?.accent_colour ?? column.faction_colour }}
            >
              {entry.sender?.avatar?.url && (
                <img
                  src={entry.sender.avatar.url}
                  alt={entry.sender.name}
                  className="size-full object-cover"
                />
              )}
            </span>
            <span className="min-w-0">
              <span
                className="text-gothic block truncate text-2xl"
                style={{ color: entry.sender?.accent_colour ?? column.faction_colour }}
              >
                {entry.sender?.name ?? column.faction}
              </span>
              <span className="block truncate text-xl text-muted-foreground">
                {entry.sender?.title ?? column.faction}
              </span>
            </span>
          </div>

          <div className="relative min-h-0 flex-[5] overflow-hidden bg-background">
            {hero ? (
              <HeroLayer media={hero} fallback={still} index={index} reduceMotion={reduceMotion} />
            ) : (
              <div className="flex h-full items-center justify-center p-6">
                <p className="dispatch text-center text-2xl text-muted-foreground">
                  Vox-only transmission
                </p>
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-[4] flex-col p-5">
            <h3 className="shrink-0 text-4xl leading-tight text-foreground">{entry.title}</h3>
            {body && (
              <BodyPages
                text={body}
                reduceMotion={reduceMotion}
                onDone={noop}
                className="mt-3 min-h-0 flex-1"
                baseFontPx={22}
                minFontPx={18}
              />
            )}
          </div>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center p-8 text-center">
          <p className="text-gothic text-3xl" style={{ color: column.faction_colour }}>
            {column.faction}
          </p>
          <p className="mt-6 text-4xl text-muted-foreground">— no transmission —</p>
        </div>
      )}
    </article>
  );
}

function splitDwellMs(item: DisplayItem) {
  const longest = Math.max(
    0,
    ...(item.columns ?? []).map((column) => column.item?.body?.length ?? 0),
  );
  return PAGE_MS + Math.min(PAGE_MS * 3, Math.floor(longest / 450) * 7000);
}

function noop() {
  /* split-card columns page independently; the card timer advances the loop */
}


function Dwell({ ms, onDone }: { ms: number; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, ms);
    return () => clearTimeout(timer);
  }, [ms, onDone]);
  return null;
}

function bodyTextFor(item: DisplayItem) {
  if (item.kind === "dispatch") {
    return item.reveal_mode === "media_only" ? null : (item.body ?? null);
  }
  if (item.kind === "effect") return item.body ?? null;
  return null;
}

function Heading({ item }: { item: DisplayItem }) {
  if (item.kind === "dispatch") {
    return (
      <div className="shrink-0">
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
      </div>
    );
  }

  if (item.kind === "score") {
    return (
      <div className="shrink-0">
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
    );
  }

  if (item.kind === "effect") {
    return (
      <div className="shrink-0">
        <p className="text-gothic text-2xl tracking-[0.4em] text-accent capitalize">
          {String(item.category ?? "").replace("_", " ")} · turn {item.turn}
        </p>
        <h2 className="mt-3 text-6xl text-foreground">{item.title}</h2>
      </div>
    );
  }

  return (
    <div className="shrink-0">
      <p className="text-gothic text-2xl tracking-[0.4em] text-muted-foreground">
        {item.system ?? "Battle"} · resolved
      </p>
      <h2 className="mt-3 text-6xl text-foreground">{item.title}</h2>
      {item.mission && <p className="mt-2 text-3xl text-muted-foreground">{item.mission}</p>}
    </div>
  );
}

function Trailer({ item }: { item: DisplayItem }) {
  if (item.kind !== "match") return null;
  return (
    <ul className="mt-6 shrink-0 space-y-3">
      {(item.participants ?? []).map((participant, i) => (
        <li key={i} className="flex items-baseline gap-5 text-3xl">
          <span className="text-gothic" style={{ color: participant.faction_colour ?? undefined }}>
            {participant.player}
          </span>
          <span className="text-muted-foreground capitalize">{participant.role}</span>
          <span className="text-accent capitalize">{participant.outcome ?? ""}</span>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------- body pages */

const BODY_CLASS = "dispatch whitespace-pre-wrap leading-relaxed text-muted-foreground";

/**
 * Splits the body into screenfuls that actually fit, measuring against the
 * real stage height. Nothing is ever clipped, truncated or scrolled.
 */
function BodyPages({
  text,
  className,
  reduceMotion,
  onDone,
  baseFontPx = 30,
  minFontPx = 24,
}: {
  text: string;
  className: string;
  reduceMotion: boolean;
  onDone: () => void;
  baseFontPx?: number;
  minFontPx?: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<string[][]>([]);
  const [fontPx, setFontPx] = useState(baseFontPx);
  const [page, setPage] = useState(0);

  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paragraphs.length === 0) {
      setPages([]);
      return;
    }

    const available = node.clientHeight;
    let size = baseFontPx;
    let laid = layout(node, paragraphs, available, size);
    // A single paragraph too tall for the stage: shrink up to 20% before we
    // resort to breaking it mid-sentence.
    if (laid.split) {
      size = minFontPx;
      laid = layout(node, paragraphs, available, size);
    }
    setFontPx(size);
    setPages(laid.pages);
    setPage(0);
  }, [text, baseFontPx, minFontPx]);

  useEffect(() => {
    if (pages.length === 0) return;
    const timer = setTimeout(() => {
      if (page + 1 < pages.length) setPage(page + 1);
      else onDone();
    }, PAGE_MS);
    return () => clearTimeout(timer);
  }, [page, pages, onDone]);

  // Nothing measurable to page through: hold once, then move on.
  useEffect(() => {
    if (pages.length > 0) return;
    const timer = setTimeout(onDone, PAGE_MS);
    return () => clearTimeout(timer);
  }, [pages, onDone]);

  const current = pages[page] ?? [];

  return (
    <div ref={host} className={`relative overflow-hidden ${className}`}>
      <div
        key={page}
        className={reduceMotion ? "" : "page-fade"}
        style={{ fontSize: `${fontPx}px` }}
      >
        {current.map((paragraph, i) => (
          <p key={i} className={`${BODY_CLASS} ${i > 0 ? "mt-4" : ""}`}>
            {paragraph}
          </p>
        ))}
      </div>

      {pages.length > 1 && (
        <p className="absolute right-1 bottom-0 text-base text-muted-foreground/60">
          {page + 1} / {pages.length}
        </p>
      )}
    </div>
  );
}

/** Measures paragraphs against the real stage height and cuts them into pages. */
function layout(host: HTMLElement, paragraphs: string[], available: number, fontPx: number) {
  const ruler = document.createElement("div");
  ruler.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:${host.clientWidth}px;font-size:${fontPx}px;`;
  host.appendChild(ruler);

  const fits = (lines: string[]) => {
    ruler.innerHTML = "";
    lines.forEach((line, i) => {
      const p = document.createElement("p");
      p.className = `${BODY_CLASS} ${i > 0 ? "mt-4" : ""}`;
      p.textContent = line;
      ruler.appendChild(p);
    });
    return ruler.scrollHeight <= available;
  };

  const pages: string[][] = [];
  let current: string[] = [];
  let split = false;

  const pushCurrent = () => {
    if (current.length > 0) pages.push(current);
    current = [];
  };

  for (const paragraph of paragraphs) {
    if (fits([...current, paragraph])) {
      current.push(paragraph);
      continue;
    }
    pushCurrent();
    if (fits([paragraph])) {
      current = [paragraph];
      continue;
    }
    // Last resort: break this paragraph across pages on word boundaries.
    split = true;
    const words = paragraph.split(/\s+/);
    let chunk: string[] = [];
    for (const word of words) {
      if (chunk.length > 0 && !fits([[...chunk, word].join(" ")])) {
        pages.push([chunk.join(" ")]);
        chunk = [word];
      } else {
        chunk.push(word);
      }
    }
    if (chunk.length > 0) current = [chunk.join(" ")];
  }
  pushCurrent();

  host.removeChild(ruler);
  return { pages: pages.length > 0 ? pages : [paragraphs], split };
}

/* ------------------------------------------------------------------ media */

/**
 * Fills the stage with the hero item and drifts slowly across it, so an image
 * of any shape never letterboxes. Video that a TV refuses to autoplay falls
 * back to its first frame and is treated as a still — never a play button.
 */
function HeroLayer({
  media,
  fallback,
  index,
  reduceMotion,
}: {
  media: NonNullable<DisplayItem["hero"]>;
  fallback?: NonNullable<DisplayItem["hero"]> | null;
  index: number;
  reduceMotion: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [portrait, setPortrait] = useState(false);
  const [failed, setFailed] = useState(false);
  const [stalled, setStalled] = useState(false);

  useEffect(() => {
    const node = video.current;
    if (!node) return;
    node.muted = true;
    let attempts = 0;
    let gaveUp = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const tryPlay = async () => {
      if (gaveUp) return;
      try {
        await node.play();
      } catch {
        // Some TV browsers reject play() before the first frame is ready, or
        // refuse autoplay entirely. Retry a few times as data arrives; only
        // then settle for a panned still of the first frame.
        attempts += 1;
        if (attempts < 5) {
          retry = setTimeout(() => void tryPlay(), 800);
        } else {
          gaveUp = true;
          setStalled(true);
          node.pause();
          try {
            node.currentTime = 0.05;
          } catch {
            /* some sources refuse a seek; the poster frame is fine */
          }
        }
      }
    };

    void tryPlay();
    node.addEventListener("loadeddata", tryPlay);
    node.addEventListener("canplay", tryPlay);
    return () => {
      if (retry) clearTimeout(retry);
      node.removeEventListener("loadeddata", tryPlay);
      node.removeEventListener("canplay", tryPlay);
    };
  }, [media.url]);

  if ((!media.url || failed) && fallback?.url) {
    return (
      <div className="absolute inset-0 overflow-hidden">
        <img
          src={fallback.url}
          alt={fallback.alt_text ?? fallback.caption ?? ""}
          className={`h-full w-full ${reduceMotion ? "object-contain" : "object-cover"}`}
        />
      </div>
    );
  }

  if (!media.url || failed) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-10">
        <p className="dispatch max-w-[80%] text-center text-3xl text-muted-foreground">
          {media.alt_text ?? media.caption ?? ""}
        </p>
      </div>
    );
  }

  const pan = reduceMotion
    ? ""
    : `ken ${portrait ? "ken-v" : index % 2 === 0 ? "ken-a" : "ken-b"}`;
  const fit = reduceMotion ? "object-contain" : "object-cover";
  const style = { ["--kb" as string]: `${PAGE_MS}ms` } as React.CSSProperties;

  return (
    <div className="absolute inset-0 overflow-hidden">
      {media.kind === "video" ? (
        <video
          ref={video}
          src={media.url}
          autoPlay
          muted
          playsInline
          loop
          preload="auto"
          webkit-playsinline="true"
          className={`h-full w-full ${fit} ${pan}`}
          style={style}
          onError={() => setFailed(true)}
          onLoadedMetadata={(e) =>
            setPortrait(e.currentTarget.videoHeight > e.currentTarget.videoWidth)
          }
        />
      ) : media.kind === "audio" ? (
        <div className="flex h-full w-full items-center justify-center">
          <p className="dispatch text-3xl text-muted-foreground">
            {media.caption ?? media.alt_text ?? "Vox transmission"}
          </p>
        </div>
      ) : (
        <img
          src={media.url}
          alt={media.alt_text ?? media.caption ?? ""}
          className={`h-full w-full ${fit} ${pan}`}
          style={style}
          onError={() => setFailed(true)}
          onLoad={(e) =>
            setPortrait(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)
          }
        />
      )}
    </div>
  );
}

function RevealStage({ item, reduceMotion }: { item: RevealItem; reduceMotion: boolean }) {
  return (
    <div
      key={item.score_event_id}
      className={`flex min-h-0 flex-1 flex-col justify-center ${reduceMotion ? "" : "display-in"}`}
    >
      <p className="text-gothic text-3xl tracking-[0.5em] text-accent">Sealed orders unsealed</p>
      <h2 className="mt-4 text-6xl text-foreground xl:text-7xl">{item.title}</h2>
      {item.body && (
        <p className="dispatch mt-6 line-clamp-4 text-3xl leading-relaxed text-muted-foreground">
          {item.body}
        </p>
      )}
      <p className="mt-8 text-4xl" style={{ color: item.faction_colour ?? undefined }}>
        {item.player ?? "Unknown agent"} · {item.faction ?? "—"}
      </p>
      <p className="text-gothic mt-2 text-8xl text-accent">+{item.points}</p>
    </div>
  );
}

const resultTierLabels: Record<string, string> = {
  major: "MAJOR VICTORY",
  minor: "MINOR VICTORY",
  draw: "DRAW",
};

function ResultCard({ outcome, eventName }: { outcome: DisplayOutcome; eventName: string }) {
  return (
    <div
      className="flex h-screen w-screen cursor-none flex-col items-center justify-center overflow-hidden px-16 text-center"
      style={{ backgroundColor: outcome.faction_colour ?? "var(--color-background)" }}
    >
      <p className="text-gothic text-3xl tracking-widest text-foreground/70">{eventName}</p>
      <p className="text-gothic mt-6 text-7xl tracking-widest text-foreground xl:text-8xl">
        {resultTierLabels[outcome.tier] ?? outcome.tier}
      </p>
      {outcome.faction && (
        <p className="text-gothic mt-6 text-6xl text-foreground xl:text-7xl">{outcome.faction}</p>
      )}
      <p className="mt-8 text-4xl text-foreground">{outcome.name}</p>
      {outcome.flavour && (
        <p className="mt-4 max-w-5xl text-3xl text-foreground/80">{outcome.flavour}</p>
      )}
    </div>
  );
}
