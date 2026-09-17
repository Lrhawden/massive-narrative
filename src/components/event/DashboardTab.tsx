import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Ban, ClipboardCheck, Pencil } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TurnControl } from "./TurnControl";
import { PostComposer } from "./PostComposer";
import { DispatchBody } from "./DispatchBody";
import { MediaAttachments } from "./MediaAttachments";
import { SenderBadge } from "./SenderBadge";
import { DisplayPanel } from "./DisplayPanel";
import { ScoringCapsPanel } from "./ScoringCapsPanel";
import { useEventFactions } from "./hooks";

export function DashboardTab({
  eventId,
  currentTurn,
  status,
  onOpenApprovals,
}: {
  eventId: string;
  currentTurn: number;
  status: string;
  onOpenApprovals: () => void;
}) {
  const queryClient = useQueryClient();
  const factions = useEventFactions(eventId);

  // Live updates for staff too — turn advances and new rows land without a refresh.
  useEffect(() => {
    const channel = supabase
      .channel(`staff-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "effects" }, () =>
        queryClient.invalidateQueries({ queryKey: ["effects", eventId] }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, () =>
        queryClient.invalidateQueries({ queryKey: ["posts", eventId] }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "score_events" }, () =>
        queryClient.invalidateQueries({ queryKey: ["scores", eventId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, queryClient]);

  const scores = useQuery({
    queryKey: ["scores", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("score_events")
        .select("id, faction_id, points, released_on_turn")
        .eq("event_id", eventId);
      if (error) throw error;
      return data;
    },
  });

  const approvals = useQuery({
    queryKey: ["approvals", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("results")
        .select("id, notes, matches!inner(id, name, event_id, game_systems(name))")
        .eq("status", "pending")
        .eq("matches.event_id", eventId);
      if (error) throw error;
      return data;
    },
  });

  const effects = useQuery({
    queryKey: ["effects", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("effects")
        .select("*")
        .eq("event_id", eventId)
        .order("starts_on_turn");
      if (error) throw error;
      return data;
    },
  });

  const posts = useQuery({
    queryKey: ["posts", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select(
          "*, senders(name, title, accent_colour, avatar:media(storage_path, alt_text)), post_media(position, media(*))",
        )
        .eq("event_id", eventId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const tally = (factions.data ?? [])
    .map((faction) => {
      const rows = (scores.data ?? []).filter((row) => row.faction_id === faction.id);
      return {
        ...faction,
        released: rows
          .filter((row) => row.released_on_turn !== null)
          .reduce((sum, row) => sum + (row.points ?? 0), 0),
        banked: rows
          .filter((row) => row.released_on_turn === null)
          .reduce((sum, row) => sum + (row.points ?? 0), 0),
      };
    })
    .sort((a, b) => b.released - a.released);
  const topScore = Math.max(1, ...tally.map((row) => row.released));

  const active = (effects.data ?? []).filter((effect: any) => effect.status === "active");
  const pending = (effects.data ?? []).filter((effect: any) => effect.status === "pending");
  const queuedPosts = (posts.data ?? []).filter((post: any) => post.status === "queued");
  const sentPosts = (posts.data ?? []).filter((post: any) => post.status === "sent");

  const upcomingTurns = Array.from(
    new Set([
      ...queuedPosts.map((post: any) => post.fires_on_turn ?? currentTurn + 1),
      ...pending.map((effect: any) => effect.starts_on_turn),
    ]),
  ).sort((a, b) => a - b);

  return (
    <div className="space-y-6">
      <TurnControl eventId={eventId} currentTurn={currentTurn} />

      <DisplayPanel eventId={eventId} status={status} />

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Live scores</h2>
        <ul className="mt-4 space-y-4">
          {tally.length === 0 && <li className="text-lg text-muted-foreground">No factions yet.</li>}
          {tally.map((faction) => (
            <li key={faction.id}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-lg text-foreground">{faction.name}</span>
                <span className="flex items-baseline gap-2">
                  <span className="text-gothic text-2xl text-accent">{faction.released}</span>
                  {faction.banked > 0 && (
                    <span className="text-base text-muted-foreground/70">
                      +{faction.banked} banked
                    </span>
                  )}
                </span>
              </div>
              <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.round((faction.released / topScore) * 100)}%`,
                    backgroundColor: faction.colour,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <ScoringCapsPanel eventId={eventId} currentTurn={currentTurn} />

      <section className="panel p-5">
        <div className="flex items-center gap-3">
          <h2 className="text-xl text-foreground">Pending approvals</h2>
          <span className="text-gothic rounded-full bg-primary px-3 py-0.5 text-base text-primary-foreground">
            {approvals.data?.length ?? 0}
          </span>
        </div>
        <ul className="mt-4 space-y-2">
          {(approvals.data?.length ?? 0) === 0 && (
            <li className="text-lg text-muted-foreground">Nothing waiting.</li>
          )}
          {approvals.data?.map((row: any) => (
            <li key={row.id} className="text-lg text-foreground">
              {row.matches?.game_systems?.name ?? "Match"} · {row.matches?.name}
            </li>
          ))}
        </ul>
        <Button variant="outline" className="mt-4 h-13 w-full text-lg" onClick={onOpenApprovals}>
          <ClipboardCheck className="mr-2 size-5" aria-hidden /> Open the approval queue
        </Button>
      </section>

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Active effects</h2>
        <ul className="mt-4 space-y-3">
          {active.length === 0 && (
            <li className="text-lg text-muted-foreground">Nothing live right now.</li>
          )}
          {active.map((effect: any) => (
            <ActiveEffect
              key={effect.id}
              effect={effect}
              eventId={eventId}
              currentTurn={currentTurn}
            />
          ))}
        </ul>
      </section>

      <PostComposer eventId={eventId} currentTurn={currentTurn} />

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Queue</h2>
        {upcomingTurns.length === 0 && (
          <p className="mt-3 text-lg text-muted-foreground">Nothing scheduled.</p>
        )}
        <div className="mt-4 space-y-5">
          {upcomingTurns.map((turn) => (
            <div key={turn}>
              <p className="text-gothic text-sm text-accent">Turn {turn}</p>
              <ul className="mt-2 space-y-1 text-lg text-foreground">
                {queuedPosts
                  .filter((post: any) => (post.fires_on_turn ?? currentTurn + 1) === turn)
                  .map((post: any) => (
                    <li key={post.id}>
                      <EditablePost post={post} eventId={eventId} label="Dispatch" />
                    </li>
                  ))}
                {pending
                  .filter((effect: any) => effect.starts_on_turn === turn)
                  .map((effect: any) => (
                    <li key={effect.id}>Effect — {effect.title}</li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Sent dispatches</h2>
        <ul className="mt-4 space-y-4">
          {sentPosts.length === 0 && (
            <li className="text-lg text-muted-foreground">Nothing sent yet.</li>
          )}
          {sentPosts.map((post: any) => (
            <li key={post.id} className="rounded-lg border border-border p-4">
              <p className="text-gothic text-sm text-muted-foreground">
                {post.target_type === "all" ? "Everyone" : post.target_type}
              </p>
              {post.senders && (
                <div className="mt-2">
                  <SenderBadge sender={post.senders} avatar={post.senders.avatar} />
                </div>
              )}
              <EditablePost post={post} eventId={eventId} showBody />
              <MediaAttachments
                items={[...(post.post_media ?? [])]
                  .sort((a: any, b: any) => a.position - b.position)
                  .map((row: any) => row.media)
                  .filter(Boolean)}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Lets staff correct a dispatch's name (and text) after it was queued or sent. */
function EditablePost({
  post,
  eventId,
  label,
  showBody = false,
}: {
  post: any;
  eventId: string;
  label?: string;
  showBody?: boolean;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(post.title as string);
  const [body, setBody] = useState((post.body as string | null) ?? "");

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("posts")
        .update({ title: title.trim(), body: body.trim() || null })
        .eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Dispatch updated.");
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ["posts", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (editing) {
    return (
      <div className="mt-1 space-y-3">
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`post-title-${post.id}`}>
            Name
          </Label>
          <Input
            id={`post-title-${post.id}`}
            className="h-13 text-lg"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`post-body-${post.id}`}>
            Text
          </Label>
          <Textarea
            id={`post-body-${post.id}`}
            className="min-h-24 text-lg"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <div className="flex gap-3">
          <Button
            className="h-13 flex-1 text-lg"
            disabled={!title.trim() || save.isPending}
            onClick={() => save.mutate()}
          >
            Save
          </Button>
          <Button
            variant="outline"
            className="h-13 text-lg"
            onClick={() => {
              setTitle(post.title as string);
              setBody((post.body as string | null) ?? "");
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h3 className="mt-1 text-lg text-foreground">
          {label ? `${label} — ` : ""}
          {post.title}
        </h3>
        <Button
          variant="ghost"
          className="h-10 shrink-0 px-3 text-base"
          onClick={() => setEditing(true)}
        >
          <Pencil className="mr-2 size-4" aria-hidden /> Edit
        </Button>
      </div>
      {showBody && post.body && (
        <DispatchBody text={post.body} className="mt-2 text-base text-muted-foreground" />
      )}
    </>
  );
}

function ActiveEffect({
  effect,
  eventId,
  currentTurn,
}: {
  effect: any;
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(effect.title as string);
  const [body, setBody] = useState((effect.body as string | null) ?? "");
  const [duration, setDuration] = useState(
    effect.duration_turns === null ? "" : String(effect.duration_turns),
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["effects", eventId] });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("effects")
        .update({
          title: title.trim(),
          body: body.trim() || null,
          duration_turns: duration ? Number(duration) : null,
        })
        .eq("id", effect.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Effect updated.");
      setEditing(false);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("effects")
        .update({ status: "cancelled" })
        .eq("id", effect.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Effect cancelled.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const endsOn =
    effect.duration_turns === null ? null : effect.starts_on_turn + effect.duration_turns;
  const expiresNext = endsOn !== null && endsOn <= currentTurn + 1;

  return (
    <li className="rounded-lg border border-border p-4">
      <p className="text-gothic text-sm text-accent capitalize">
        {String(effect.category).replace("_", " ")} · {effect.visibility}
        {expiresNext ? " · expires next turn" : ""}
      </p>

      {editing ? (
        <div className="mt-3 space-y-3">
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`edit-title-${effect.id}`}>
              Title
            </Label>
            <Input
              id={`edit-title-${effect.id}`}
              className="h-13 text-lg"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`edit-body-${effect.id}`}>
              Text
            </Label>
            <Textarea
              id={`edit-body-${effect.id}`}
              className="min-h-24 text-lg"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`edit-dur-${effect.id}`}>
              Duration (blank = permanent)
            </Label>
            <Input
              id={`edit-dur-${effect.id}`}
              className="h-13 text-lg"
              inputMode="numeric"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </div>
          <div className="flex gap-3">
            <Button className="h-13 flex-1 text-lg" onClick={() => save.mutate()}>
              Save
            </Button>
            <Button
              variant="outline"
              className="h-13 text-lg"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <h3 className="mt-1 text-lg text-foreground">{effect.title}</h3>
          {effect.body && <p className="mt-1 text-base text-muted-foreground">{effect.body}</p>}
          <p className="mt-1 text-base text-muted-foreground">
            From turn {effect.starts_on_turn} ·{" "}
            {endsOn === null ? "permanent" : `ends turn ${endsOn}`}
          </p>
          <div className="mt-3 flex gap-3">
            <Button
              variant="outline"
              className="h-12 flex-1 text-base"
              onClick={() => setEditing(true)}
            >
              <Pencil className="mr-2 size-4" aria-hidden /> Edit
            </Button>
            <Button
              variant="ghost"
              className="h-12 flex-1 text-base text-destructive"
              onClick={() => cancel.mutate()}
            >
              <Ban className="mr-2 size-4" aria-hidden /> Cancel
            </Button>
          </div>
        </>
      )}
    </li>
  );
}
