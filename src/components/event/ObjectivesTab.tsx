import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PickField, visibilities } from "./EffectLibraryTab";
import { useEventFactions, useEventPlayers } from "./hooks";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const statuses = ["open", "achieved", "failed"] as const;

export function ObjectivesTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [points, setPoints] = useState("1");
  const [visibility, setVisibility] = useState("public");
  const [factionId, setFactionId] = useState("");
  const [playerId, setPlayerId] = useState("");

  const objectives = useQuery({
    queryKey: ["objectives", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("objectives")
        .select("*, factions(name, colour), players(display_name)")
        .eq("event_id", eventId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["objectives", eventId] });

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("objectives").insert({
        event_id: eventId,
        title: title.trim(),
        body: body.trim() || null,
        points: Number(points) || 0,
        visibility,
        assigned_faction_id: factionId || null,
        assigned_player_id: playerId || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle("");
      setBody("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("objectives").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("objectives").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <form
        className="panel space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) add.mutate();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="obj-title" className="text-base">
            Objective
          </Label>
          <Input
            id="obj-title"
            className="h-13 text-lg"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Hold the promethium refinery"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="obj-body" className="text-base">
            Detail
          </Label>
          <Textarea
            id="obj-body"
            className="min-h-24 text-lg"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="obj-points" className="text-base">
              Points
            </Label>
            <Input
              id="obj-points"
              className="h-13 text-lg"
              inputMode="numeric"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </div>
          <PickField
            label="Visibility"
            value={visibility}
            options={visibilities}
            onChange={setVisibility}
          />
          <div className="space-y-2">
            <Label className="text-base">Faction (optional)</Label>
            <Select value={factionId} onValueChange={setFactionId}>
              <SelectTrigger className="!h-13 text-lg" aria-label="Objective faction">
                <SelectValue placeholder="No faction" />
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
          <div className="space-y-2">
            <Label className="text-base">Player (optional)</Label>
            <Select value={playerId} onValueChange={setPlayerId}>
              <SelectTrigger className="!h-13 text-lg" aria-label="Objective player">
                <SelectValue placeholder="No player" />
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
        </div>
        <Button type="submit" size="lg" className="h-13 text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Add objective
        </Button>
      </form>

      <ul className="space-y-3">
        {objectives.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No objectives yet.</li>
        )}
        {objectives.data?.map((objective) => (
          <li key={objective.id} className="panel p-5">
            <p className="text-gothic text-sm text-accent">
              {objective.visibility === "player"
                ? `Secret · ${objective.players?.display_name ?? "unassigned"}`
                : objective.visibility === "faction"
                  ? `Faction · ${objective.factions?.name ?? "unassigned"}`
                  : objective.visibility}
            </p>
            <h4 className="mt-1 text-xl text-foreground">{objective.title}</h4>
            {objective.body && (
              <p className="mt-2 text-lg text-muted-foreground">{objective.body}</p>
            )}
            <p className="mt-2 text-base text-muted-foreground">{objective.points} pts</p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="w-40">
                <PickField
                  label="Status"
                  value={objective.status}
                  options={statuses}
                  onChange={(status) => setStatus.mutate({ id: objective.id, status })}
                />
              </div>
              <Button
                variant="ghost"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(objective.id)}
                aria-label={`Delete ${objective.title}`}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
