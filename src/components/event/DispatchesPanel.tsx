import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Pencil, Pin, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DispatchBody } from "./DispatchBody";
import { MediaAttachments } from "./MediaAttachments";
import { SenderBadge } from "./SenderBadge";
import {
  describeSchedule,
  dripTimes,
  formatWhen,
  fromLocalInput,
  isArchived,
  isCurrent,
} from "./postLifecycle";
import { CollapsiblePanel } from "./CollapsiblePanel";
import { HeroPicker } from "./HeroPicker";
import { useEventMedia } from "./media";

type Filter = "live" | "queued" | "archived" | "deleted";

type PostPatch = {
  archived_at?: string | null;
  deleted_at?: string | null;
  pinned?: boolean;
  expires_on_turn?: number | null;
  expires_at?: string | null;
};


const filters: { value: Filter; label: string }[] = [
  { value: "live", label: "Live" },
  { value: "queued", label: "Waiting" },
  { value: "archived", label: "Archive" },
  { value: "deleted", label: "Deleted" },
];

export function DispatchesPanel({
  eventId,
  currentTurn,
}: {
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("live");
  const [selected, setSelected] = useState<string[]>([]);
  const [expiryMode, setExpiryMode] = useState<"never" | "turn" | "time">("turn");
  const [expiryTurn, setExpiryTurn] = useState(String(currentTurn + 1));
  const [expiryAt, setExpiryAt] = useState("");
  const [dripFrom, setDripFrom] = useState("");
  const [dripTo, setDripTo] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [confirmDrip, setConfirmDrip] = useState(false);
  const [hardTarget, setHardTarget] = useState<{ id: string; title: string } | null>(null);
  const [typed, setTyped] = useState("");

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

  const rows = useMemo(() => {
    const all = (posts.data ?? []) as any[];
    const now = new Date();
    const list = all.filter((post) => {
      if (filter === "deleted") return Boolean(post.deleted_at);
      if (post.deleted_at) return false;
      if (filter === "queued") return post.status !== "sent" || !isCurrentOrArchived(post, now);
      if (filter === "archived") return isArchived(post, currentTurn, now);
      return isCurrent(post, currentTurn, now);
    });
    if (filter === "live") {
      return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    }
    return list;
  }, [posts.data, filter, currentTurn]);

  function isCurrentOrArchived(post: any, now: Date) {
    return isCurrent(post, currentTurn, now) || isArchived(post, currentTurn, now);
  }

  const chosen = rows.filter((row: any) => selected.includes(row.id));
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["posts", eventId] });

  const bulk = useMutation({
    mutationFn: async (patch: PostPatch) => {
      if (selected.length === 0) throw new Error("Choose some dispatches first.");
      const { error } = await supabase.from("posts").update(patch).in("id", selected);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Dispatches updated.");
      setSelected([]);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const applyExpiry = useMutation({
    mutationFn: async () => {
      if (selected.length === 0) throw new Error("Choose some dispatches first.");
      const patch: PostPatch = { expires_on_turn: null, expires_at: null };
      if (expiryMode === "turn") {
        const turn = Number(expiryTurn);
        if (!Number.isFinite(turn) || turn <= 0) throw new Error("Give a turn number.");
        patch.expires_on_turn = turn;
      }
      if (expiryMode === "time") {
        const at = fromLocalInput(expiryAt);
        if (!at) throw new Error("Choose the date and time they should expire.");
        patch.expires_at = at;
      }
      const { error } = await supabase.from("posts").update(patch).in("id", selected);
      if (error) throw error;
    },

    onSuccess: () => {
      toast.success("Expiry set.");
      setSelected([]);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const drip = useMutation({
    mutationFn: async () => {
      const from = fromLocalInput(dripFrom);
      const to = fromLocalInput(dripTo);
      if (!from || !to) throw new Error("Choose a start and an end date.");
      if (new Date(to) <= new Date(from)) throw new Error("The end must be after the start.");
      const unsent = chosen.filter((row: any) => !row.sent_at || row.visible_from);
      if (unsent.length === 0) throw new Error("Choose some dispatches that have not gone out yet.");
      const times = dripTimes(from, to, unsent.length);
      for (const [index, row] of unsent.entries()) {
        const at = times[index]!;
        const { error } = await supabase
          .from("posts")
          .update({
            status: "sent",
            mode: "scheduled",
            fires_on_turn: null,
            visible_from: at,
            sent_at: at,
          })
          .eq("id", row.id);
        if (error) throw error;
      }
      return unsent.length;
    },
    onSuccess: (count) => {
      toast.success(`${count} dispatches spaced out.`);
      setSelected([]);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const hardDelete = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("hard_delete_post", { _post_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Dispatch deleted for good.");
      setHardTarget(null);
      setTyped("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const release = useMutation({
    mutationFn: async () => {
      const now = new Date().toISOString();
      const unreleased = chosen.filter((row: any) => row.status !== "sent");
      if (unreleased.length === 0) return 0;
      const { error } = await supabase
        .from("posts")
        .update({ status: "sent", sent_at: now, visible_from: now })
        .in("id", unreleased.map((row: any) => row.id));
      if (error) throw error;
      return unreleased.length;
    },
    onSuccess: (count) => {
      toast.success(`${count} dispatches released.`);
      setSelected([]);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const sentCount = chosen.filter((row: any) => row.status === "sent").length;
  const unreleasedCount = chosen.filter((row: any) => row.status !== "sent").length;
  const turnBound = chosen.filter(
    (row: any) => row.status !== "sent" && row.fires_on_turn != null,
  );

  return (
    <CollapsiblePanel title="Dispatches">
      <div className="flex flex-wrap gap-2">
        {filters.map((option) => (
          <Button
            key={option.value}
            type="button"
            variant={filter === option.value ? "default" : "outline"}
            className="h-11 text-base"
            onClick={() => {
              setFilter(option.value);
              setSelected([]);
            }}
          >
            {option.label}
          </Button>
        ))}
      </div>

      {selected.length > 0 && (
        <div className="mt-4 space-y-4 rounded-lg border border-border p-4">
          <p className="text-base text-foreground">{selected.length} selected</p>

          <div className="space-y-3">
            <Label className="text-base">Set expiry</Label>
            <div className="flex flex-wrap items-center gap-3">
              {(["never", "turn", "time"] as const).map((mode) => (
                <label key={mode} className="flex items-center gap-2 text-base text-foreground">
                  <input
                    type="radio"
                    name="bulk-expiry"
                    className="size-5"
                    checked={expiryMode === mode}
                    onChange={() => setExpiryMode(mode)}
                  />
                  {mode === "never" ? "Never" : mode === "turn" ? "On turn" : "At date and time"}
                </label>
              ))}
              {expiryMode === "turn" && (
                <Input
                  className="h-12 w-24 text-lg"
                  inputMode="numeric"
                  aria-label="Bulk expiry turn"
                  value={expiryTurn}
                  onChange={(e) => setExpiryTurn(e.target.value)}
                />
              )}
              {expiryMode === "time" && (
                <Input
                  type="datetime-local"
                  className="h-12 text-lg"
                  aria-label="Bulk expiry date and time"
                  value={expiryAt}
                  onChange={(e) => setExpiryAt(e.target.value)}
                />
              )}
              <Button
                className="h-12 text-base"
                disabled={applyExpiry.isPending}
                onClick={() => applyExpiry.mutate()}
              >
                Apply
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              className="h-12 text-base"
              disabled={release.isPending || unreleasedCount === 0}
              onClick={() => setConfirmRelease(true)}
            >
              Release now
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => bulk.mutate({ archived_at: new Date().toISOString() })}
            >
              <Archive className="mr-2 size-4" aria-hidden /> Archive now
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => bulk.mutate({ archived_at: null })}
            >
              <ArchiveRestore className="mr-2 size-4" aria-hidden /> Restore from archive
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => bulk.mutate({ pinned: true })}
            >
              <Pin className="mr-2 size-4" aria-hidden /> Pin
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => bulk.mutate({ pinned: false })}
            >
              Unpin
            </Button>
            {filter === "deleted" ? (
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => bulk.mutate({ deleted_at: null })}
              >
                Restore
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="h-12 text-base text-destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="mr-2 size-4" aria-hidden /> Delete
              </Button>
            )}
          </div>

          <div className="space-y-3">
            <Label className="text-base">Drip schedule — space releases evenly</Label>
            <div className="flex flex-wrap items-center gap-3">
              <Input
                type="datetime-local"
                className="h-12 text-lg"
                aria-label="Drip start"
                value={dripFrom}
                onChange={(e) => setDripFrom(e.target.value)}
              />
              <Input
                type="datetime-local"
                className="h-12 text-lg"
                aria-label="Drip end"
                value={dripTo}
                onChange={(e) => setDripTo(e.target.value)}
              />
              <Button
                variant="outline"
                className="h-12 text-base"
                disabled={drip.isPending}
                onClick={() => (turnBound.length > 0 ? setConfirmDrip(true) : drip.mutate())}
              >
                Space them out
              </Button>
            </div>
          </div>
        </div>
      )}

      <ul className="mt-5 space-y-4">
        {rows.length === 0 && <li className="text-lg text-muted-foreground">Nothing here.</li>}
        {rows.map((post: any) => (
          <li key={post.id} className="rounded-lg border border-border p-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-2 size-5 shrink-0"
                aria-label={`Select ${post.title}`}
                checked={selected.includes(post.id)}
                onChange={(e) =>
                  setSelected((current) =>
                    e.target.checked
                      ? [...current, post.id]
                      : current.filter((id) => id !== post.id),
                  )
                }
              />
              <div className="min-w-0 flex-1">
                <p className="text-gothic flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span>{post.target_type === "all" ? "Everyone" : post.target_type}</span>
                  {post.pinned && <span className="text-accent">· pinned</span>}
                  {post.deleted_at && <span className="text-destructive">· deleted</span>}
                  {!post.deleted_at && post.archived_at && <span>· archived</span>}
                </p>
                {post.senders && (
                  <div className="mt-2">
                    <SenderBadge sender={post.senders} avatar={post.senders.avatar} />
                  </div>
                )}
                <DispatchRow post={post} eventId={eventId} currentTurn={currentTurn} />
                <MediaAttachments
                  items={[...(post.post_media ?? [])]
                    .sort((a: any, b: any) => a.position - b.position)
                    .map((row: any) => row.media)
                    .filter(Boolean)}
                />
                {filter === "deleted" && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Button
                      variant="outline"
                      className="h-11 text-base"
                      onClick={async () => {
                        const { error } = await supabase
                          .from("posts")
                          .update({ deleted_at: null })
                          .eq("id", post.id);
                        if (error) toast.error(error.message);
                        else {
                          toast.success("Dispatch restored.");
                          invalidate();
                        }
                      }}
                    >
                      Restore
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11 text-base text-destructive"
                      onClick={() => {
                        setHardTarget({ id: post.id, title: post.title });
                        setTyped("");
                      }}
                    >
                      Delete for good
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <AlertDialog open={confirmRelease} onOpenChange={setConfirmRelease}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Release {unreleasedCount} dispatches now?</AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-relaxed">
              Players will see them immediately. Releasing cannot be undone from here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them waiting</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmRelease(false);
                release.mutate();
              }}
            >
              Release now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDrip} onOpenChange={setConfirmDrip}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Space them out?</AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-relaxed">
              {turnBound.length === 1 ? "1 selected dispatch is" : `${turnBound.length} selected dispatches are`}{" "}
              tied to a turn ({turnBound.map((row: any) => row.title).join(", ")}). Spacing them out removes the
              turn number, so they will no longer fire with that turn.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the turns</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDrip(false);
                drip.mutate();
              }}
            >
              Space them out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.length} dispatches?</AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-relaxed">
              {sentCount > 0
                ? `${sentCount} of them have already gone out to players, and will disappear from their feed and the big screen.`
                : "None of them have gone out yet."}{" "}
              You can restore them from the Deleted list.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDelete(false);
                bulk.mutate({ deleted_at: new Date().toISOString() });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(hardTarget)}
        onOpenChange={(open) => {
          if (!open) setHardTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{hardTarget?.title}” for good?</AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-relaxed">
              This cannot be undone, and removes who has read it. Type DELETE to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            className="h-13 text-lg"
            aria-label="Type DELETE to confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={typed.trim().toUpperCase() !== "DELETE" || hardDelete.isPending}
              onClick={() => hardTarget && hardDelete.mutate(hardTarget.id)}
            >
              Delete for good
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CollapsiblePanel>
  );
}

/** Title, body and schedule of one dispatch, editable in place. */
function DispatchRow({
  post,
  eventId,
  currentTurn,
}: {
  post: any;
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const media = useEventMedia(eventId);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(post.title as string);
  const [body, setBody] = useState((post.body as string | null) ?? "");
  const [heroId, setHeroId] = useState<string | null>(post.hero_media_id ?? null);
  const [revealMode, setRevealMode] = useState<string>(post.reveal_mode ?? "instant");
  const [revealDelay, setRevealDelay] = useState(String(post.reveal_delay_ms ?? 2500));
  const hero = useMemo(
    () => (media.data ?? []).find((row) => row.id === heroId) ?? null,
    [media.data, heroId],
  );

  function resetDraft() {
    setTitle(post.title as string);
    setBody((post.body as string | null) ?? "");
    setHeroId(post.hero_media_id ?? null);
    setRevealMode(post.reveal_mode ?? "instant");
    setRevealDelay(String(post.reveal_delay_ms ?? 2500));
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("posts")
        .update({
          title: title.trim(),
          body: body.trim() || null,
          hero_media_id: heroId,
          reveal_mode: heroId ? revealMode : "instant",
          reveal_delay_ms: Number(revealDelay) || 2500,
        })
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

  const summary = describeSchedule({
    release: post.visible_from ? "time" : post.status === "queued" ? "turn" : "now",
    releaseTurn: post.fires_on_turn,
    releaseAt: post.visible_from,
    expiry: post.expires_at ? "time" : post.expires_on_turn != null ? "turn" : "never",
    expiryTurn: post.expires_on_turn,
    expiryAt: post.expires_at,
    pinned: Boolean(post.pinned),
  });

  if (editing) {
    return (
      <div className="mt-2 space-y-3">
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`row-title-${post.id}`}>
            Name
          </Label>
          <Input
            id={`row-title-${post.id}`}
            className="h-13 text-lg"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`row-body-${post.id}`}>
            Text
          </Label>
          <Textarea
            id={`row-body-${post.id}`}
            className="min-h-24 text-lg"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <HeroPicker
          media={media.data}
          hero={hero}
          onHeroChange={(row) => setHeroId(row?.id ?? null)}
          revealMode={revealMode}
          onRevealModeChange={setRevealMode}
          revealDelay={revealDelay}
          onRevealDelayChange={setRevealDelay}
          idPrefix={`row-${post.id}`}
        />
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
              resetDraft();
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
        <h3 className="mt-1 text-lg text-foreground">{post.title}</h3>
        <Button
          variant="ghost"
          className="h-10 shrink-0 px-3 text-base"
          onClick={() => setEditing(true)}
        >
          <Pencil className="mr-2 size-4" aria-hidden /> Edit
        </Button>
      </div>
      {post.body && <DispatchBody text={post.body} className="mt-2 text-base text-muted-foreground" />}
      <p className="mt-2 text-base text-muted-foreground">{summary}</p>
      {post.sent_at && !post.visible_from && (
        <p className="text-base text-muted-foreground">
          Sent {formatWhen(post.sent_at)} · turn {post.fires_on_turn ?? currentTurn}
        </p>
      )}
    </>
  );
}
