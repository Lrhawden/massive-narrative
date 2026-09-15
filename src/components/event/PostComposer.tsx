import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Bold, Italic, Send, Upload, X } from "lucide-react";


import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DispatchBody } from "./DispatchBody";
import { DispatchReveal, HeroMedia } from "./HeroReveal";
import { MediaAttachments } from "./MediaAttachments";
import { SenderBadge } from "./SenderBadge";
import { useEventFactions, useEventPlayers } from "./hooks";
import { uploadMedia, useEventMedia, useEventSenders, type MediaRow } from "./media";


const targets = [
  { value: "all", label: "Everyone" },
  { value: "faction", label: "A faction" },
  { value: "player", label: "A single player" },
  { value: "staff", label: "Staff only" },
];

export function PostComposer({
  eventId,
  currentTurn,
}: {
  eventId: string;
  currentTurn: number;
}) {
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);
  const senders = useEventSenders(eventId);
  const media = useEventMedia(eventId);
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetType, setTargetType] = useState("all");
  const [factionId, setFactionId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [senderId, setSenderId] = useState("");
  const [attachments, setAttachments] = useState<MediaRow[]>([]);
  const [hero, setHero] = useState<MediaRow | null>(null);
  const [revealMode, setRevealMode] = useState("instant");
  const [revealDelay, setRevealDelay] = useState("2500");
  const [scheduleTurn, setScheduleTurn] = useState(String(currentTurn + 1));
  const [preview, setPreview] = useState(false);

  const sender = senders.data?.find((row) => row.id === senderId);
  const avatar = (media.data ?? []).find((row) => row.id === sender?.avatar_media_id) ?? null;

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const rows: MediaRow[] = [];
      for (const file of files) rows.push(await uploadMedia(eventId, file));
      return rows;
    },
    onSuccess: (rows) => {
      setAttachments((current) => [...current, ...rows]);
      queryClient.invalidateQueries({ queryKey: ["media", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function move(index: number, delta: number) {
    setAttachments((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      const a = next[index]!;
      const b = next[target]!;
      next[index] = b;
      next[target] = a;
      return next;
    });
  }

  const save = useMutation({
    mutationFn: async (mode: "now" | "schedule") => {
      if (!title.trim()) throw new Error("Give the dispatch a title.");
      if (targetType === "faction" && !factionId) throw new Error("Choose a faction.");
      if (targetType === "player" && !playerId) throw new Error("Choose a player.");
      const fires = Number(scheduleTurn);
      if (mode === "schedule" && (!Number.isFinite(fires) || fires <= currentTurn)) {
        throw new Error(`Schedule for a turn after ${currentTurn}.`);
      }
      const { data: post, error } = await supabase
        .from("posts")
        .insert({
          event_id: eventId,
          title: title.trim(),
          body: body.trim() || null,
          sender_id: senderId || null,
          hero_media_id: hero?.id ?? null,
          reveal_mode: hero ? revealMode : "instant",
          reveal_delay_ms: Number(revealDelay) || 2500,
          mode: mode === "now" ? "manual" : "scheduled",
          fires_on_turn: mode === "now" ? null : fires,
          target_type: targetType,
          target_faction_id: targetType === "faction" ? factionId : null,
          target_player_id: targetType === "player" ? playerId : null,
          status: mode === "now" ? "sent" : "queued",
          sent_at: mode === "now" ? new Date().toISOString() : null,
        })
        .select("id")
        .single();
      if (error) throw error;

      if (attachments.length > 0) {
        const { error: linkError } = await supabase.from("post_media").insert(
          attachments.map((row, index) => ({
            post_id: post.id,
            media_id: row.id,
            position: index,
          })),
        );
        if (linkError) throw linkError;
      }
      return mode;
    },
    onSuccess: (mode) => {
      toast.success(mode === "now" ? "Dispatch sent." : "Dispatch queued.");
      setTitle("");
      setBody("");
      setAttachments([]);
      setHero(null);
      setRevealMode("instant");
      queryClient.invalidateQueries({ queryKey: ["posts", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function wrap(mark: string) {
    setBody((current) => `${current}${mark}text${mark}`);
  }

  return (
    <section className="panel p-5">
      <h2 className="text-xl text-foreground">Dispatch</h2>

      <div className="mt-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="post-title" className="text-base">
            Title
          </Label>
          <Input
            id="post-title"
            className="h-13 text-lg"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Vox transmission: the refinery burns"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="post-body" className="text-base">
              Body
            </Label>
            <div className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                className="h-10 px-3"
                aria-label="Insert bold"
                onClick={() => wrap("**")}
              >
                <Bold className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-10 px-3"
                aria-label="Insert italic"
                onClick={() => wrap("*")}
              >
                <Italic className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-10 px-3 text-base"
                onClick={() => setPreview((p) => !p)}
              >
                {preview ? "Edit" : "Preview"}
              </Button>
            </div>
          </div>
          {preview ? (
            <div className="rounded-md border border-border p-4 text-lg">
              {hero ? (
                <DispatchReveal
                  hero={hero}
                  body={body || "Nothing written yet."}
                  revealMode={revealMode}
                  revealDelayMs={Number(revealDelay) || 2500}
                />
              ) : (
                <DispatchBody text={body || "Nothing written yet."} />
              )}
            </div>
          ) : (
            <Textarea
              id="post-body"
              className="dispatch min-h-40 text-lg"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={"++ PRIORITY ALPHA ++\n\nThe **refinery** has fallen…"}
            />
          )}
        </div>

        <div className="space-y-2">
          <Label className="text-base">From</Label>
          <Select value={senderId} onValueChange={setSenderId}>
            <SelectTrigger className="!h-13 text-lg" aria-label="Dispatch sender">
              <SelectValue placeholder="Unattributed" />
            </SelectTrigger>
            <SelectContent>
              {senders.data?.map((row) => (
                <SelectItem key={row.id} value={row.id} className="text-lg">
                  {row.name}
                  {row.title ? ` — ${row.title}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {sender && (
            <div className="rounded-md border border-border p-3">
              <SenderBadge sender={sender} avatar={avatar} />
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-base">Lead image</Label>
            {hero && (
              <Button
                type="button"
                variant="ghost"
                className="h-10 px-3 text-base text-destructive"
                onClick={() => {
                  setHero(null);
                  setRevealMode("instant");
                }}
              >
                <X className="mr-1 size-4" aria-hidden /> Clear
              </Button>
            )}
          </div>

          {hero ? (
            <HeroMedia item={hero} />
          ) : (
            <p className="text-base text-muted-foreground">
              {(media.data?.length ?? 0) === 0
                ? "Upload something below first."
                : "Pick one item to lead the dispatch."}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {media.data
              ?.filter((row) => row.id !== hero?.id)
              .slice(0, 8)
              .map((row) => (
                <Button
                  key={row.id}
                  type="button"
                  variant="ghost"
                  className="h-11 text-base"
                  onClick={() => setHero(row)}
                >
                  ★ {row.caption ?? row.alt_text ?? row.kind}
                </Button>
              ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-base">Reveal</Label>
              <Select value={revealMode} onValueChange={setRevealMode} disabled={!hero}>
                <SelectTrigger className="!h-13 text-lg" aria-label="Reveal mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="instant" className="text-lg">
                    Image and text together
                  </SelectItem>
                  <SelectItem value="media_first" className="text-lg">
                    Image first, then text types in
                  </SelectItem>
                  <SelectItem value="media_only" className="text-lg">
                    Image only — text never shown
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hero && revealMode === "media_first" && (
              <div className="space-y-2">
                <Label htmlFor="reveal-delay" className="text-base">
                  Hold for (ms)
                </Label>
                <Input
                  id="reveal-delay"
                  className="h-13 text-lg"
                  inputMode="numeric"
                  value={revealDelay}
                  onChange={(e) => setRevealDelay(e.target.value)}
                />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-base">Attachments</Label>
            <Button
              type="button"
              variant="outline"
              className="h-11 text-base"
              disabled={upload.isPending}
              onClick={() => fileInput.current?.click()}
            >
              <Upload className="mr-2 size-4" aria-hidden />
              {upload.isPending ? "Uploading…" : "Add"}
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept="image/*,video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) upload.mutate(files);
                e.target.value = "";
              }}
            />
          </div>

          {attachments.length > 0 && (
            <ul className="space-y-2">
              {attachments.map((row, index) => (
                <li
                  key={row.id}
                  className="flex items-center gap-2 rounded-md border border-border p-3"
                >
                  <span className="flex-1 truncate text-base text-foreground">
                    {index + 1}. {row.caption ?? row.alt_text ?? row.kind}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 px-3"
                    aria-label="Move earlier"
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 px-3"
                    aria-label="Move later"
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 px-3 text-destructive"
                    aria-label="Remove attachment"
                    onClick={() =>
                      setAttachments((current) => current.filter((item) => item.id !== row.id))
                    }
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {preview && attachments.length > 0 && <MediaAttachments items={attachments} />}

          {(media.data?.length ?? 0) > 0 && (
            <div className="flex flex-wrap gap-2">
              {media.data
                ?.filter((row) => !attachments.some((item) => item.id === row.id))
                .slice(0, 8)
                .map((row) => (
                  <Button
                    key={row.id}
                    type="button"
                    variant="ghost"
                    className="h-11 text-base"
                    onClick={() => setAttachments((current) => [...current, row])}
                  >
                    + {row.caption ?? row.alt_text ?? row.kind}
                  </Button>
                ))}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-base">Send to</Label>
            <Select value={targetType} onValueChange={setTargetType}>
              <SelectTrigger className="!h-13 text-lg" aria-label="Dispatch target">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {targets.map((target) => (
                  <SelectItem key={target.value} value={target.value} className="text-lg">
                    {target.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {targetType === "faction" && (
            <div className="space-y-2">
              <Label className="text-base">Faction</Label>
              <Select value={factionId} onValueChange={setFactionId}>
                <SelectTrigger className="!h-13 text-lg" aria-label="Dispatch faction">
                  <SelectValue placeholder="Choose faction" />
                </SelectTrigger>
                <SelectContent>
                  {factions.data?.map((faction) => (
                    <SelectItem key={faction.id} value={faction.id} className="text-lg">
                      {faction.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {targetType === "player" && (
            <div className="space-y-2">
              <Label className="text-base">Player</Label>
              <Select value={playerId} onValueChange={setPlayerId}>
                <SelectTrigger className="!h-13 text-lg" aria-label="Dispatch player">
                  <SelectValue placeholder="Choose player" />
                </SelectTrigger>
                <SelectContent>
                  {players.data?.map((player) => (
                    <SelectItem key={player.id} value={player.id} className="text-lg">
                      {player.display_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="post-turn" className="text-base">
              Schedule for turn
            </Label>
            <Input
              id="post-turn"
              className="h-13 text-lg"
              inputMode="numeric"
              value={scheduleTurn}
              onChange={(e) => setScheduleTurn(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            className="h-14 flex-1 text-lg"
            disabled={save.isPending}
            onClick={() => save.mutate("now")}
          >
            <Send className="mr-2 size-5" aria-hidden /> Send now
          </Button>
          <Button
            variant="outline"
            className="h-14 flex-1 text-lg"
            disabled={save.isPending}
            onClick={() => save.mutate("schedule")}
          >
            Schedule for turn {scheduleTurn || "?"}
          </Button>
        </div>
      </div>
    </section>
  );
}
