import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { LogOut, Send } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { getMatchForSubmission, submitResult } from "@/lib/results.functions";
import { DispatchReveal } from "@/components/event/HeroReveal";
import { MediaAttachments } from "@/components/event/MediaAttachments";
import { useMediaUrls } from "@/components/event/media";
import { SenderBadge } from "@/components/event/SenderBadge";
import { PlayerRules } from "@/components/event/PlayerRules";
import { PlayerGallery } from "@/components/event/PlayerGallery";

import { PlayerTrackers } from "@/components/event/PlayerTrackers";
import { tierLabels, type VictoryTier } from "@/components/event/victory";
import { isArchived, isCurrent } from "@/components/event/postLifecycle";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/play")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My Campaign — Massive Narrative" },
      {
        name: "description",
        content: "Your faction, your dispatches, live effects and every match you are fighting.",
      },
      { property: "og:title", content: "My Campaign — Massive Narrative" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        property: "og:description",
        content: "Your dispatches, the effects in play and your matches this turn.",
      },
    ],
  }),
  component: PlayerScreen,
});

const statusLabels: Record<string, string> = {
  pending: "Not played",
  submitted: "Awaiting DM approval",
  approved: "Result approved",
  rejected: "Sent back by the DM",
};

function PlayerScreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return null;

      const { data: player, error } = await supabase
        .from("players")
        .select(
          "id, display_name, event_id, faction_id, avatar:media!players_avatar_media_id_fkey(storage_path, alt_text), factions(name, colour), events(name, current_turn, status, final_turn, outcome_condition_id, outcome_turn)",
        )
        .eq("auth_user_id", userData.user.id)
        .maybeSingle();
      if (error) throw error;
      if (!player) return null;

      const { data: participations, error: matchError } = await supabase
        .from("match_participants")
        .select("id, role, outcome, match_id, matches(name, mission, status, game_systems(name))")
        .eq("player_id", player.id);
      if (matchError) throw matchError;

      return { player, participations: participations ?? [] };
    },
  });

  const eventId = me.data?.player.event_id;
  const playerId = me.data?.player.id;
  const currentTurn = me.data?.player.events?.current_turn ?? 0;
  const knownTurn = useRef<number | null>(null);
  const avatarPath = me.data?.player.avatar?.storage_path ?? null;
  const avatarUrls = useMediaUrls(avatarPath ? [avatarPath] : []);
  const avatarUrl = avatarPath ? avatarUrls.data?.[avatarPath] : undefined;


  const feed = useQuery({
    queryKey: ["player-posts", eventId],
    enabled: Boolean(eventId && playerId),
    queryFn: async () => {
      // Nudge the housekeeping so time-based releases and expiries land even if
      // no one on staff is looking at the campaign right now.
      if (eventId) await supabase.rpc("sweep_posts", { _event_id: eventId });
      const [{ data: posts, error }, { data: reads, error: readError }] = await Promise.all([
        supabase
          .from("posts")
          .select(
            "id, title, body, target_type, status, sent_at, created_at, reveal_mode, reveal_delay_ms, pinned, fires_on_turn, visible_from, expires_on_turn, expires_at, archived_at, deleted_at, hero:media!posts_hero_media_id_fkey(*), senders(name, title, accent_colour, avatar:media(storage_path, alt_text)), post_media(position, media(*))",
          )
          .eq("status", "sent")
          .order("sent_at", { ascending: false, nullsFirst: false }),
        supabase.from("post_reads").select("post_id").eq("player_id", playerId!),
      ]);
      if (error) throw error;
      if (readError) throw readError;
      const readIds = new Set((reads ?? []).map((row) => row.post_id));
      return (posts ?? []).map((post) => ({ ...post, unread: !readIds.has(post.id) }));
    },
  });


  // The declared result. RLS only ever returns the condition once it is declared.
  const outcome = useQuery({
    queryKey: ["player-outcome", eventId, me.data?.player.events?.outcome_condition_id],
    enabled: Boolean(me.data?.player.events?.outcome_condition_id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("victory_conditions")
        .select("id, name, tier, flavour, factions:winner_faction_id(name, colour)")
        .eq("id", me.data!.player.events!.outcome_condition_id!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as any;
      return {
        name: row.name as string,
        tier: row.tier as VictoryTier,
        flavour: (row.flavour ?? null) as string | null,
        faction: (row.factions?.name ?? null) as string | null,
        colour: (row.factions?.colour ?? null) as string | null,
      };
    },
  });

  const effects = useQuery({
    queryKey: ["player-effects", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("effects")
        .select("id, title, body, category, starts_on_turn, duration_turns, status")
        .order("starts_on_turn");
      if (error) throw error;
      return data;
    },
  });

  const objectives = useQuery({
    queryKey: ["player-objectives", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("objectives")
        .select("id, title, body, points, status, assigned_player_id, claim_limit")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  // Only ever this player's own claims: RLS hides everyone else's.
  const myClaims = useQuery({
    queryKey: ["player-claims", playerId],
    enabled: Boolean(playerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("objective_claims")
        .select(
          "id, objective_id, status, review_note, claimed_on_turn, created_at, points_awarded, points_refused, cap_applied",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });


  // A player's own cap position. Faction headroom is withheld by the database
  // while sealed rows exist, so hidden scores can never be inferred.
  const myCaps = useQuery({
    queryKey: ["my-headroom", playerId],
    enabled: Boolean(playerId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_score_headroom");
      if (error) throw error;
      return (data ?? null) as unknown as {
        player_total: number;
        player_cap: number | null;
        player_remaining: number | null;
      } | null;
    },
  });

  // Sealed rows count towards the tally but arrive with their reason stripped
  // out by the database, so nothing about a secret order leaks here.
  const standings = useQuery({
    queryKey: ["player-standings", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const [{ data: factions, error: fErr }, { data: rows, error: sErr }] = await Promise.all([
        supabase.from("factions").select("id, name, colour").eq("event_id", eventId!),
        supabase.rpc("player_score_feed"),
      ]);
      if (fErr) throw fErr;
      if (sErr) throw sErr;
      const scores = (rows ?? []) as unknown as {
        id: string;
        faction_id: string | null;
        points: number;
        released_on_turn: number | null;
        sealed: boolean;
        reason: string | null;
      }[];
      const tally = (factions ?? [])
        .map((faction) => ({
          ...faction,
          total: scores
            .filter((row) => row.faction_id === faction.id)
            .reduce((sum, row) => sum + (row.points ?? 0), 0),
        }))
        .sort((a, b) => b.total - a.total);
      const names = new Map((factions ?? []).map((f) => [f.id, f]));
      return {
        tally,
        rows: scores.map((row) => ({
          ...row,
          factionName: row.faction_id ? (names.get(row.faction_id)?.name ?? null) : null,
          factionColour: row.faction_id ? (names.get(row.faction_id)?.colour ?? null) : null,
        })),
      };
    },
  });

  // Live campaign: dispatches, effect changes and turn advances land without a refresh.
  useEffect(() => {
    if (!eventId) return;
    const channel = supabase
      .channel(`player-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () => {
        queryClient.invalidateQueries({ queryKey: ["player-posts", eventId] });
        toast("New dispatch received.");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "effects" }, () => {
        queryClient.invalidateQueries({ queryKey: ["player-effects", eventId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "score_events" }, () => {
        queryClient.invalidateQueries({ queryKey: ["player-standings", eventId] });
        queryClient.invalidateQueries({ queryKey: ["my-headroom", playerId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "objectives" }, () => {
        queryClient.invalidateQueries({ queryKey: ["player-objectives", eventId] });
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "events", filter: `id=eq.${eventId}` },
        () => {
          queryClient.invalidateQueries();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, queryClient]);

  // Announce a turn change once we have seen one already.
  useEffect(() => {
    if (knownTurn.current !== null && knownTurn.current !== currentTurn) {
      toast(`Turn ${currentTurn} has begun.`);
    }
    knownTurn.current = currentTurn;
  }, [currentTurn]);

  // Current versus archived. A dispatch that expires while it is on screen stays
  // put until the next visit, so nobody loses their place mid-read.
  const allPosts = (feed.data ?? []) as any[];
  const sticky = useRef<Set<string>>(new Set());
  const [showArchive, setShowArchive] = useState(false);
  const currentPosts = allPosts.filter(
    (post) => isCurrent(post, currentTurn) || sticky.current.has(post.id),
  );
  for (const post of currentPosts) sticky.current.add(post.id);
  const pinnedPosts = currentPosts.filter((post) => post.pinned);
  const livePosts = currentPosts.filter((post) => !post.pinned);
  const archivedPosts = allPosts.filter(
    (post) => isArchived(post, currentTurn) && !sticky.current.has(post.id),
  );
  const archiveGroups = Array.from(
    archivedPosts.reduce((map: Map<string, any[]>, post: any) => {
      const key = post.fires_on_turn != null ? `Turn ${post.fires_on_turn}` : "Earlier";
      map.set(key, [...(map.get(key) ?? []), post]);
      return map;
    }, new Map<string, any[]>()),
  );

  // Mark everything on screen as read.
  const unreadIds = currentPosts.filter((post) => post.unread).map((post) => post.id);
  const unreadCount = unreadIds.length;

  useEffect(() => {
    if (!playerId || unreadIds.length === 0) return;
    const ids = [...unreadIds];
    const timer = setTimeout(() => {
      // Highlight stays until their next visit; the receipts are written now.
      // One row at a time so an already-recorded read can't block the rest.
      void (async () => {
        for (const postId of ids) {
          await supabase.from("post_reads").insert({ post_id: postId, player_id: playerId });
        }
      })();
    }, 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId, unreadIds.join(",")]);

  async function leave() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  if (me.isLoading) {
    return <main className="px-5 py-10 text-muted-foreground">Loading your campaign…</main>;
  }

  if (!me.data) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-2xl text-foreground">No campaign found</h1>
        <p className="mt-3 text-muted-foreground">
          Your code isn't linked to a player. Enter it again from the entrance.
        </p>
        <Button className="mt-6 h-14 w-full text-lg" onClick={leave}>
          Back to the entrance
        </Button>
      </main>
    );
  }

  const { player, participations } = me.data;
  const factionColour = player.factions?.colour ?? "var(--color-accent)";
  const liveEffects = (effects.data ?? []).filter((effect) => effect.status === "active");
  const event = player.events as unknown as {
    name: string;
    status: string;
    current_turn: number;
    final_turn: number | null;
    outcome_condition_id: string | null;
    outcome_turn: number | null;
  } | null;

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-8">
      {outcome.data && (
        <section
          className="panel mb-6 p-6 text-center"
          style={{ backgroundColor: outcome.data.colour ?? "var(--color-card)" }}
        >
          <p className="text-gothic text-3xl tracking-widest text-foreground">
            {tierLabels[outcome.data.tier]}
          </p>
          {outcome.data.faction && (
            <p className="text-gothic mt-2 text-4xl text-foreground">{outcome.data.faction}</p>
          )}
          <p className="mt-2 text-xl text-foreground">{outcome.data.name}</p>
          {outcome.data.flavour && (
            <p className="mt-2 text-lg text-foreground/80">{outcome.data.flavour}</p>
          )}
        </section>
      )}

      {!outcome.data && event?.final_turn !== null && event?.final_turn !== undefined && (
        <p className="text-gothic mb-6 rounded-md bg-primary px-4 py-3 text-center text-2xl tracking-widest text-primary-foreground">
          FINAL TURN
        </p>
      )}

      <header className="panel p-6" style={{ borderTop: `6px solid ${factionColour}` }}>
        <p className="text-gothic text-sm text-muted-foreground">{player.events?.name}</p>
        <div className="mt-1 flex items-center gap-4">
          {avatarUrl && (
            <img
              src={avatarUrl}
              alt={player.avatar?.alt_text ?? `${player.display_name}'s warlord`}
              className="size-20 shrink-0 rounded-full border-2 object-cover"
              style={{ borderColor: factionColour }}
            />
          )}
          <div className="min-w-0">
            <h1 className="text-3xl text-foreground">{player.display_name}</h1>
            <p className="text-gothic mt-1 text-xl" style={{ color: factionColour }}>
              {player.factions?.name ?? "Unassigned"}
            </p>
          </div>
        </div>

        <p className="mt-3 flex flex-wrap items-center gap-3 text-lg text-muted-foreground">
          <span>
            Turn {currentTurn} · {player.events?.status}
          </span>
          {unreadCount > 0 && (
            <span className="text-gothic rounded-full bg-primary px-3 py-0.5 text-base text-primary-foreground">
              {unreadCount} new
            </span>
          )}
        </p>
      </header>

      {myCaps.data && myCaps.data.player_cap !== null && (
        <section className="panel mt-6 p-5">
          <p className="text-lg text-foreground">
            Your score: {myCaps.data.player_total} of {myCaps.data.player_cap}
          </p>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.round((myCaps.data.player_total / Math.max(1, myCaps.data.player_cap)) * 100))}%`,
                backgroundColor: factionColour,
              }}
            />
          </div>
          {(myCaps.data.player_remaining ?? 1) <= 0 && (
            <p className="mt-3 text-base text-muted-foreground">
              You're at your cap for this event. You can still claim objectives to deny them — they
              just won't add to your score.
            </p>
          )}
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-2xl text-foreground">In Effect</h2>
        <div className="mt-4 space-y-3">
          {liveEffects.length === 0 && (
            <p className="text-lg text-muted-foreground">Nothing in play this turn.</p>
          )}
          {liveEffects.map((effect) => {
            const remaining =
              effect.duration_turns === null
                ? null
                : effect.starts_on_turn + effect.duration_turns - currentTurn;
            return (
              <article key={effect.id} className="panel p-5">
                <p className="text-gothic text-sm text-accent capitalize">
                  {effect.category.replace("_", " ")}
                </p>
                <h3 className="mt-1 text-xl text-foreground">{effect.title}</h3>
                {effect.body && <p className="mt-2 text-lg text-muted-foreground">{effect.body}</p>}
                <p className="mt-2 text-base text-muted-foreground">
                  {remaining === null
                    ? "Permanent"
                    : `${Math.max(remaining, 0)} turn${remaining === 1 ? "" : "s"} remaining`}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      {pinnedPosts.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl text-foreground">Standing orders</h2>
          <div className="mt-4 space-y-3">
            {pinnedPosts.map((post: any) => (
              <DispatchCard key={post.id} post={post} factionColour={factionColour} pinned />
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-2xl text-foreground">Dispatches</h2>
        <div className="mt-4 space-y-3">
          {livePosts.length === 0 && (
            <p className="text-lg text-muted-foreground">No dispatches right now.</p>
          )}
          {livePosts.map((post: any) => (
            <DispatchCard key={post.id} post={post} factionColour={factionColour} />
          ))}
        </div>

        {archiveGroups.length > 0 && (
          <div className="mt-6">
            <Button
              variant="outline"
              className="h-13 w-full text-lg"
              onClick={() => setShowArchive((open) => !open)}
            >
              {showArchive ? "Hide older dispatches" : `Older dispatches (${archivedPosts.length})`}
            </Button>
            {showArchive && (
              <div className="mt-4 space-y-6">
                {archiveGroups.map(([label, group]) => (
                  <div key={label}>
                    <p className="text-gothic text-sm text-accent">{label}</p>
                    <div className="mt-2 space-y-3">
                      {group.map((post: any) => (
                        <DispatchCard key={post.id} post={post} factionColour={factionColour} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>


      <section className="mt-10">
        <h2 className="text-2xl text-foreground">My Matches</h2>
        <div className="mt-4 space-y-3">
          {participations.length === 0 && (
            <p className="text-lg text-muted-foreground">
              No matches assigned yet. Your DM will add them.
            </p>
          )}
          {participations.map((entry) => (
            <MatchCard key={entry.id} entry={entry} />
          ))}
        </div>
      </section>

      {(objectives.data?.length ?? 0) > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl text-foreground">Objectives</h2>
          <div className="mt-4 space-y-3">
            {objectives.data?.map((objective) => (
              <ObjectiveCard
                key={objective.id}
                objective={objective as any}
                secret={objective.assigned_player_id === player.id}
                claims={(myClaims.data ?? []).filter(
                  (claim) => claim.objective_id === objective.id,
                )}
                onClaimed={() => {
                  queryClient.invalidateQueries({ queryKey: ["player-claims", playerId] });
                }}
              />
            ))}

          </div>
        </section>
      )}

      {(standings.data?.tally.length ?? 0) > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl text-foreground">Standings</h2>
          <ul className="mt-4 space-y-2">
            {standings.data?.tally.map((faction) => (
              <li key={faction.id} className="panel flex items-center gap-4 p-4">
                <span
                  className="size-6 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: faction.colour }}
                  aria-hidden
                />
                <span className="flex-1 text-lg text-foreground">{faction.name}</span>
                <span className="text-gothic text-xl text-accent">{faction.total}</span>
              </li>
            ))}
          </ul>

          {(standings.data?.rows.length ?? 0) > 0 && (
            <ul className="mt-4 space-y-2">
              {standings.data?.rows.map((row) => (
                <li key={row.id} className="flex items-center gap-3 px-1 text-base">
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ backgroundColor: row.factionColour ?? "transparent" }}
                    aria-hidden
                  />
                  <span className="text-muted-foreground">{row.factionName ?? "—"}</span>
                  <span className="text-gothic text-accent">{row.points}</span>
                  <span
                    className={
                      row.sealed
                        ? "text-gothic flex-1 tracking-widest text-muted-foreground/80"
                        : "flex-1 text-muted-foreground"
                    }
                  >
                    {row.sealed ? "SEALED ORDERS" : (row.reason ?? "—")}
                  </span>
                  <span className="text-muted-foreground/70">Turn {row.released_on_turn}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <PlayerTrackers eventId={eventId} playerId={playerId} />

      <PlayerRules eventId={eventId} />

      <PlayerGallery eventId={eventId} />


      <Button variant="outline" className="mt-10 h-14 w-full text-lg" onClick={leave}>
        <LogOut className="mr-2 size-5" aria-hidden /> Sign out
      </Button>
    </main>
  );
}

type Participation = {
  id: string;
  role: string;
  outcome: string | null;
  match_id: string;
  matches: {
    name: string;
    mission: string | null;
    status: string;
    game_systems: { name: string } | null;
  } | null;
};

function MatchCard({ entry }: { entry: Participation }) {
  const [open, setOpen] = useState(false);
  const status = entry.matches?.status ?? "pending";
  const canSubmit = status === "pending" || status === "rejected";

  return (
    <article className="panel p-5">
      <p className="text-gothic text-sm text-accent">
        {entry.matches?.game_systems?.name ?? "Game system TBC"}
      </p>
      <h3 className="mt-1 text-xl text-foreground">{entry.matches?.name}</h3>
      {entry.matches?.mission && (
        <p className="mt-1 text-lg text-muted-foreground">Mission: {entry.matches.mission}</p>
      )}
      <p className="mt-3 text-lg">
        <span className="text-muted-foreground">Your role: </span>
        <span className="text-foreground capitalize">{entry.role}</span>
      </p>
      <p className="text-lg">
        <span className="text-muted-foreground">Status: </span>
        <span className="text-foreground">{statusLabels[status] ?? status}</span>
      </p>

      {canSubmit && !open && (
        <Button className="mt-4 h-13 w-full text-lg" onClick={() => setOpen(true)}>
          <Send className="mr-2 size-5" aria-hidden /> Submit result
        </Button>
      )}
      {open && <SubmitResultForm matchId={entry.match_id} onDone={() => setOpen(false)} />}
    </article>
  );
}

function SubmitResultForm({ matchId, onDone }: { matchId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const load = useServerFn(getMatchForSubmission);
  const send = useServerFn(submitResult);
  const [notes, setNotes] = useState("");
  const [outcomes, setOutcomes] = useState<Record<string, string>>({});

  const detail = useQuery({
    queryKey: ["submit-detail", matchId],
    queryFn: () => load({ data: { matchId } }),
  });

  const save = useMutation({
    mutationFn: async () => {
      const participants = detail.data?.match.match_participants ?? [];
      const entries = participants.map((p: { id: string }) => ({
        participantId: p.id,
        outcome: outcomes[p.id] ?? "draw",
      }));
      return send({ data: { matchId, notes, outcomes: entries } });
    },
    onSuccess: () => {
      toast.success("Result sent to your DM.");
      queryClient.invalidateQueries({ queryKey: ["me"] });
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (detail.isLoading) {
    return <p className="mt-4 text-lg text-muted-foreground">Loading the roster…</p>;
  }

  const participants = detail.data?.match.match_participants ?? [];

  return (
    <form
      className="mt-5 space-y-4 border-t border-border pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {participants.map((participant: any) => (
        <div key={participant.id} className="space-y-2">
          <Label className="text-base">
            {participant.players?.display_name ?? "Participant"} ({participant.role})
          </Label>
          <Select
            value={outcomes[participant.id] ?? ""}
            onValueChange={(value) =>
              setOutcomes((prev) => ({ ...prev, [participant.id]: value }))
            }
          >
            <SelectTrigger
              className="!h-13 text-lg"
              aria-label={`Outcome for ${participant.players?.display_name ?? "participant"}`}
            >
              <SelectValue placeholder="Outcome" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="win" className="text-lg">
                Win
              </SelectItem>
              <SelectItem value="loss" className="text-lg">
                Loss
              </SelectItem>
              <SelectItem value="draw" className="text-lg">
                Draw
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      ))}

      <div className="space-y-2">
        <Label htmlFor="result-notes" className="text-base">
          What happened?
        </Label>
        <Textarea
          id="result-notes"
          className="min-h-32 text-lg"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="The Krieg line held until the third wave…"
        />
      </div>

      <div className="flex gap-3">
        <Button type="submit" className="h-13 flex-1 text-lg" disabled={save.isPending}>
          {save.isPending ? "Sending…" : "Send to DM"}
        </Button>
        <Button type="button" variant="outline" className="h-13 text-lg" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

type PlayerObjective = {
  id: string;
  title: string;
  body: string | null;
  points: number;
  status: string;
  claim_limit?: string | null;
};

type MyClaim = {
  id: string;
  objective_id: string;
  status: string;
  review_note: string | null;
  claimed_on_turn: number;
  points_awarded?: number | null;
  points_refused?: number | null;
  cap_applied?: string | null;
};

const claimLimitLine: Record<string, string> = {
  per_player_once: "Once each",
  per_player_repeatable: "Repeatable",
  once_per_faction: "Once per faction",
  once_per_event: "First only",
};

function ObjectiveCard({
  objective,
  secret,
  claims,
  onClaimed,
}: {
  objective: PlayerObjective;
  secret: boolean;
  claims: MyClaim[];
  onClaimed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");

  const latest = claims[0];
  const pending = claims.some((claim) => claim.status === "pending");
  const approved = claims.some((claim) => claim.status === "approved");
  const approvedClaim = claims.find((claim) => claim.status === "approved");
  const limit = objective.claim_limit ?? "per_player_once";
  const repeatable = limit === "per_player_repeatable";
  const canClaim =
    !pending && (repeatable || !approved) && objective.status === "open";

  const claim = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("claim_objective", {
        _objective_id: objective.id,
        ...(notes.trim() ? { _notes: notes.trim() } : {}),
      });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Claim sent to your DM.");
      setNotes("");
      setOpen(false);
      onClaimed();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <article className="panel p-5">
      {secret && <p className="text-gothic text-sm text-accent">Secret mission</p>}
      <h3 className="mt-1 text-xl text-foreground">{objective.title}</h3>
      {objective.body && <p className="mt-2 text-lg text-muted-foreground">{objective.body}</p>}
      <p className="mt-2 text-base text-muted-foreground">
        {objective.points} pts · {objective.status} ·{" "}
        {claimLimitLine[limit] ?? "Once each"}
      </p>

      {pending && (
        <p className="text-gothic mt-3 text-lg text-accent">Claimed — awaiting DM</p>
      )}
      {!pending && approved && !repeatable && (
        <p className="text-gothic mt-3 text-lg text-accent">Claim approved</p>
      )}
      {!pending && approvedClaim && (approvedClaim.points_refused ?? 0) > 0 && (
        <p className="mt-2 text-base text-muted-foreground">
          {(approvedClaim.points_awarded ?? 0) > 0
            ? `Awarded ${approvedClaim.points_awarded} of ${(approvedClaim.points_awarded ?? 0) + (approvedClaim.points_refused ?? 0)} — you're now at your cap`
            : "Achieved, but you're at your cap — no points awarded"}
        </p>
      )}
      {!pending && latest?.status === "rejected" && (
        <p className="mt-3 text-lg text-destructive">
          Your DM sent this back{latest.review_note ? `: ${latest.review_note}` : "."}
        </p>
      )}

      {canClaim && !open && (
        <Button className="mt-4 h-13 w-full text-lg" onClick={() => setOpen(true)}>
          Claim
        </Button>
      )}

      {open && (
        <form
          className="mt-4 space-y-3 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            claim.mutate();
          }}
        >
          <Label htmlFor={`claim-${objective.id}`} className="text-base">
            What happened (optional)
          </Label>
          <Textarea
            id={`claim-${objective.id}`}
            className="min-h-24 text-lg"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="We held the refinery to the last man"
          />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" className="h-13 flex-1 text-lg" disabled={claim.isPending}>
              {claim.isPending ? "Sending…" : "Send claim"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-13 text-lg"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}


/** One dispatch as the player sees it. */
function DispatchCard({
  post,
  factionColour,
  pinned = false,
}: {
  post: any;
  factionColour: string;
  pinned?: boolean;
}) {
  return (
    <article
      className="panel p-5"
      style={post.unread ? { borderLeft: `6px solid ${factionColour}` } : undefined}
    >
      <p className="text-gothic flex items-center gap-2 text-sm text-muted-foreground">
        {post.target_type === "player"
          ? "For your eyes only"
          : post.target_type === "faction"
            ? "Faction dispatch"
            : "Campaign dispatch"}
        {pinned && <span className="text-accent">· always in force</span>}
        {post.unread && <span className="text-accent">· new</span>}
      </p>
      {post.senders && (
        <div className="mt-3">
          <SenderBadge sender={post.senders} avatar={post.senders.avatar} />
        </div>
      )}
      <h3 className="mt-2 text-xl text-foreground">{post.title}</h3>
      <DispatchReveal
        hero={(post.hero ?? null) as any}
        body={post.body}
        revealMode={post.reveal_mode ?? "instant"}
        revealDelayMs={post.reveal_delay_ms ?? 2500}
        bodyClassName="mt-3 text-lg text-muted-foreground"
      />
      <MediaAttachments
        items={[...(post.post_media ?? [])]
          .sort((a: any, b: any) => a.position - b.position)
          .map((row: any) => row.media)
          .filter(Boolean)}
      />
    </article>
  );
}
