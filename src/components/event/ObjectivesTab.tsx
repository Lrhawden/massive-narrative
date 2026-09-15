import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PickField, visibilities } from "./EffectLibraryTab";
import { useEventFactions, useEventPlayers } from "./hooks";
import { claimLimitLabels, claimLimits } from "./claims";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const statuses = ["open", "achieved", "failed"] as const;

type Draft = {
  title: string;
  body: string;
  points: string;
  visibility: string;
  factionId: string;
  playerId: string;
  claimLimit: string;
};

const emptyDraft: Draft = {
  title: "",
  body: "",
  points: "1",
  visibility: "public",
  factionId: "",
  playerId: "",
  claimLimit: "per_player_once",
};


export function ObjectivesTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);

  const [draft, setDraft] = useState<Draft>({ ...emptyDraft });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState<Draft>({ ...emptyDraft });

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
        title: draft.title.trim(),
        body: draft.body.trim() || null,
        points: Number(draft.points) || 0,
        visibility: draft.visibility,
        assigned_faction_id: draft.factionId || null,
        assigned_player_id: draft.playerId || null,
        claim_limit: draft.claimLimit,

      });
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft({ ...emptyDraft });
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!edit.title.trim()) throw new Error("Give the objective a title.");
      const { error } = await supabase
        .from("objectives")
        .update({
          title: edit.title.trim(),
          body: edit.body.trim() || null,
          points: Number(edit.points) || 0,
          visibility: edit.visibility,
          assigned_faction_id: edit.factionId || null,
          assigned_player_id: edit.playerId || null,
          claim_limit: edit.claimLimit,

        })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast.success("Objective updated.");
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

  const fields = (
    value: Draft,
    onChange: (next: Draft) => void,
    idPrefix: string,
  ) => (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-title`} className="text-base">
          Objective
        </Label>
        <Input
          id={`${idPrefix}-title`}
          className="h-13 text-lg"
          value={value.title}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          placeholder="Hold the promethium refinery"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-body`} className="text-base">
          Detail
        </Label>
        <Textarea
          id={`${idPrefix}-body`}
          className="min-h-24 text-lg"
          value={value.body}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-points`} className="text-base">
            Points
          </Label>
          <Input
            id={`${idPrefix}-points`}
            className="h-13 text-lg"
            inputMode="numeric"
            value={value.points}
            onChange={(e) => onChange({ ...value, points: e.target.value })}
          />
        </div>
        <PickField
          label="Visibility"
          value={value.visibility}
          options={visibilities}
          onChange={(visibility) => onChange({ ...value, visibility })}
        />
        <div className="space-y-2">
          <Label className="text-base">Who can claim it</Label>
          <Select
            value={value.claimLimit}
            onValueChange={(claimLimit) => onChange({ ...value, claimLimit })}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Claim limit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {claimLimits.map((option) => (
                <SelectItem key={option} value={option} className="text-lg">
                  {claimLimitLabels[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label className="text-base">Faction (optional)</Label>
          <Select
            value={value.factionId}
            onValueChange={(factionId) => onChange({ ...value, factionId })}
          >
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
          <Select
            value={value.playerId}
            onValueChange={(playerId) => onChange({ ...value, playerId })}
          >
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
    </>
  );

  return (
    <div className="space-y-6">
      <form
        className="panel space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim()) add.mutate();
        }}
      >
        {fields(draft, setDraft, "obj")}
        <Button type="submit" size="lg" className="h-13 text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Add objective
        </Button>
      </form>

      <ul className="space-y-3">
        {objectives.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No objectives yet.</li>
        )}
        {objectives.data?.map((objective) =>
          editingId === objective.id ? (
            <li key={objective.id} className="panel space-y-4 p-5">
              {fields(edit, setEdit, `obj-edit-${objective.id}`)}
              <div className="flex gap-3">
                <Button className="h-13 text-lg" onClick={() => update.mutate()}>
                  Save
                </Button>
                <Button
                  variant="outline"
                  className="h-13 text-lg"
                  onClick={() => setEditingId(null)}
                >
                  Cancel
                </Button>
              </div>
            </li>
          ) : (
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
              <p className="mt-2 text-base text-muted-foreground">
                {objective.points} pts ·{" "}
                {claimLimitLabels[(objective as { claim_limit?: string }).claim_limit ?? ""] ??
                  "Once each"}
              </p>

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
                  variant="outline"
                  className="h-12 text-base"
                  onClick={() => {
                    setEditingId(objective.id);
                    setEdit({
                      title: objective.title,
                      body: objective.body ?? "",
                      points: String(objective.points),
                      visibility: objective.visibility,
                      factionId: objective.assigned_faction_id ?? "",
                      playerId: objective.assigned_player_id ?? "",
                      claimLimit:
                        (objective as { claim_limit?: string }).claim_limit ?? "per_player_once",

                    });
                  }}
                >
                  <Pencil className="mr-2 size-4" aria-hidden /> Edit
                </Button>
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
          ),
        )}
      </ul>
    </div>
  );
}
