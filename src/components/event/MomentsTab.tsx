import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, Paperclip, Pin, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useEventFactions, useEventPlayers } from "./hooks";
import { useMediaUrls } from "./media";
type MomentPatch = {
  caption?: string | null;
  tag?: MomentTag | null;
  faction_id?: string | null;
  player_id?: string | null;
  pinned?: boolean;
  hidden?: boolean;
};

import {
  groupMomentsByTurn,
  momentTagLabels,
  momentTags,
  useEventMoments,
  type MomentRow,
  type MomentTag,
} from "./moments";

/** Everything the DM does with photos after the shutter: tidy, tag, pin, hide. */
export function MomentsTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const moments = useEventMoments(eventId);
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);
  const rows = moments.data ?? [];
  const groups = useMemo(() => groupMomentsByTurn(rows), [rows]);
  const urls = useMediaUrls(rows.map((row) => row.media?.storage_path ?? null));
  const [selected, setSelected] = useState<string[]>([]);

  const posts = useQuery({
    queryKey: ["moment-attachable-posts", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, title")
        .eq("event_id", eventId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["moments", eventId] });
  };

  const update = useMutation({
    mutationFn: async ({ ids, patch }: { ids: string[]; patch: MomentPatch }) => {
      const { error } = await supabase.from("moments").update(patch).in("id", ids);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error: Error) => toast.error(error.message),
  });


  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("moments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Photo removed.");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const attach = useMutation({
    mutationFn: async ({ moment, postId }: { moment: MomentRow; postId: string }) => {
      const { data: existing, error: readError } = await supabase
        .from("post_media")
        .select("position")
        .eq("post_id", postId);
      if (readError) throw readError;
      const next = Math.max(0, ...(existing ?? []).map((row) => row.position + 1));
      const { error } = await supabase
        .from("post_media")
        .insert({ post_id: postId, media_id: moment.media_id, position: next });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Photo added to the dispatch.");
      queryClient.invalidateQueries({ queryKey: ["posts", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );

  return (
    <section className="space-y-5">
      <div className="panel p-5">
        <h2 className="text-xl text-foreground">Photos</h2>
        <p className="mt-2 text-base text-muted-foreground">
          {rows.length} {rows.length === 1 ? "photo" : "photos"}. Use the camera button to add more —
          everything you post goes live straight away.
        </p>

        {selected.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
            <p className="text-base text-muted-foreground">{selected.length} selected</p>
            <Select
              onValueChange={(value) =>
                update.mutate({ ids: selected, patch: { tag: value as MomentTag } })
              }
            >
              <SelectTrigger className="h-12 w-44 text-base">
                <SelectValue placeholder="Tag all" />
              </SelectTrigger>
              <SelectContent>
                {momentTags.map((tag) => (
                  <SelectItem key={tag} value={tag}>
                    {momentTagLabels[tag]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => update.mutate({ ids: selected, patch: { hidden: true } })}
            >
              <EyeOff className="mr-2 size-4" aria-hidden /> Hide all
            </Button>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => update.mutate({ ids: selected, patch: { hidden: false } })}
            >
              <Eye className="mr-2 size-4" aria-hidden /> Show all
            </Button>
            <Button variant="ghost" className="h-12 text-base" onClick={() => setSelected([])}>
              Clear
            </Button>
          </div>
        )}
      </div>

      {moments.isPending && (
        <p className="text-base text-muted-foreground">
          <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden /> Loading photos…
        </p>
      )}

      {groups.map((group) => (
        <div key={group.turn} className="panel p-5">
          <h3 className="text-gothic text-lg tracking-widest text-muted-foreground">
            Turn {group.turn}
          </h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {group.rows.map((row) => {
              const src = row.media?.storage_path ? urls.data?.[row.media.storage_path] : undefined;
              return (
                <article
                  key={row.id}
                  className={`overflow-hidden rounded-lg border ${
                    row.hidden ? "border-dashed border-muted" : "border-border"
                  }`}
                >
                  <div className="relative">
                    {src ? (
                      <img
                        src={src}
                        alt={row.caption ?? "Campaign photo"}
                        loading="lazy"
                        className={`w-full ${row.hidden ? "opacity-40" : ""}`}
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center text-base text-muted-foreground">
                        Loading photo…
                      </div>
                    )}
                    <label className="absolute top-3 left-3 flex items-center gap-2 rounded-md bg-background/80 px-2 py-1">
                      <Checkbox
                        checked={selected.includes(row.id)}
                        onCheckedChange={() => toggle(row.id)}
                        aria-label="Select photo"
                      />
                    </label>
                    {row.pinned && (
                      <span className="text-gothic absolute top-3 right-3 rounded-md bg-background/80 px-2 py-1 text-sm tracking-widest text-accent">
                        Pinned
                      </span>
                    )}
                  </div>

                  <div className="space-y-3 p-4">
                    <Input
                      defaultValue={row.caption ?? ""}
                      placeholder="Caption"
                      className="h-12 text-base"
                      onBlur={(event) => {
                        const value = event.target.value.trim() || null;
                        if (value !== (row.caption ?? null)) {
                          update.mutate({ ids: [row.id], patch: { caption: value } });
                        }
                      }}
                    />

                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select
                        value={row.tag ?? ""}
                        onValueChange={(value) =>
                          update.mutate({ ids: [row.id], patch: { tag: value as MomentTag } })
                        }
                      >
                        <SelectTrigger className="h-12 text-base">
                          <SelectValue placeholder="Tag" />
                        </SelectTrigger>
                        <SelectContent>
                          {momentTags.map((tag) => (
                            <SelectItem key={tag} value={tag}>
                              {momentTagLabels[tag]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={row.faction_id ?? ""}
                        onValueChange={(value) =>
                          update.mutate({ ids: [row.id], patch: { faction_id: value } })
                        }
                      >
                        <SelectTrigger className="h-12 text-base">
                          <SelectValue placeholder="Faction" />
                        </SelectTrigger>
                        <SelectContent>
                          {(factions.data ?? []).map((faction) => (
                            <SelectItem key={faction.id} value={faction.id}>
                              {faction.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={row.player_id ?? ""}
                        onValueChange={(value) =>
                          update.mutate({ ids: [row.id], patch: { player_id: value } })
                        }
                      >
                        <SelectTrigger className="h-12 text-base">
                          <SelectValue placeholder="Player" />
                        </SelectTrigger>
                        <SelectContent>
                          {(players.data ?? []).map((player) => (
                            <SelectItem key={player.id} value={player.id}>
                              {player.display_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        className="h-12 text-base"
                        onClick={() =>
                          update.mutate({ ids: [row.id], patch: { pinned: !row.pinned } })
                        }
                      >
                        <Pin className="mr-2 size-4" aria-hidden />
                        {row.pinned ? "Unpin" : "Pin"}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-12 text-base"
                        onClick={() =>
                          update.mutate({ ids: [row.id], patch: { hidden: !row.hidden } })
                        }
                      >
                        {row.hidden ? (
                          <Eye className="mr-2 size-4" aria-hidden />
                        ) : (
                          <EyeOff className="mr-2 size-4" aria-hidden />
                        )}
                        {row.hidden ? "Show" : "Hide"}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-12 text-base text-destructive"
                        onClick={() => remove.mutate(row.id)}
                      >
                        <Trash2 className="mr-2 size-4" aria-hidden /> Delete
                      </Button>
                    </div>

                    <Select onValueChange={(postId) => attach.mutate({ moment: row, postId })}>
                      <SelectTrigger className="h-12 text-base">
                        <SelectValue placeholder="Attach to a dispatch" />
                      </SelectTrigger>
                      <SelectContent>
                        {(posts.data ?? []).map((post) => (
                          <SelectItem key={post.id} value={post.id}>
                            {post.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="sr-only">
                      <Paperclip className="size-4" aria-hidden /> attach
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
