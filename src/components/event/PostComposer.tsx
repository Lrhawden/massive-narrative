import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Bold, Italic, Send } from "lucide-react";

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
import { useEventFactions, useEventPlayers } from "./hooks";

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
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetType, setTargetType] = useState("all");
  const [factionId, setFactionId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [scheduleTurn, setScheduleTurn] = useState(String(currentTurn + 1));
  const [preview, setPreview] = useState(false);

  const save = useMutation({
    mutationFn: async (mode: "now" | "schedule") => {
      if (!title.trim()) throw new Error("Give the dispatch a title.");
      if (targetType === "faction" && !factionId) throw new Error("Choose a faction.");
      if (targetType === "player" && !playerId) throw new Error("Choose a player.");
      const fires = Number(scheduleTurn);
      if (mode === "schedule" && (!Number.isFinite(fires) || fires <= currentTurn)) {
        throw new Error(`Schedule for a turn after ${currentTurn}.`);
      }
      const { error } = await supabase.from("posts").insert({
        event_id: eventId,
        title: title.trim(),
        body: body.trim() || null,
        mode: mode === "now" ? "manual" : "scheduled",
        fires_on_turn: mode === "now" ? null : fires,
        target_type: targetType,
        target_faction_id: targetType === "faction" ? factionId : null,
        target_player_id: targetType === "player" ? playerId : null,
        status: mode === "now" ? "sent" : "queued",
        sent_at: mode === "now" ? new Date().toISOString() : null,
      });
      if (error) throw error;
      return mode;
    },
    onSuccess: (mode) => {
      toast.success(mode === "now" ? "Dispatch sent." : "Dispatch queued.");
      setTitle("");
      setBody("");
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
              <DispatchBody text={body || "Nothing written yet."} />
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
