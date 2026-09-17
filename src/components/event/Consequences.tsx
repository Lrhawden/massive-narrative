import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PickField,
  categories,
  targetTypes,
  useDefinitions,
  visibilities,
} from "./EffectLibraryTab";
import { useEventFactions, useEventPlayers } from "./hooks";

export type EffectDraft = {
  title: string;
  body: string;
  category: string;
  target_type: string;
  target_faction_id: string;
  target_player_id: string;
  starts_on_turn: string;
  duration_turns: string;
  visibility: string;
  source_definition_id: string | null;
};

export const blankEffect = (startTurn: number): EffectDraft => ({
  title: "",
  body: "",
  category: "narrative",
  target_type: "all",
  target_faction_id: "",
  target_player_id: "",
  starts_on_turn: String(startTurn),
  duration_turns: "",
  visibility: "public",
  source_definition_id: null,
});

/** Turn a draft into the jsonb shape approve_result expects. */
export function effectDraftToPayload(draft: EffectDraft, fallbackTurn: number) {
  return {
    title: draft.title.trim(),
    body: draft.body.trim(),
    category: draft.category,
    target_type: draft.target_type,
    target_faction_id: draft.target_faction_id,
    target_player_id: draft.target_player_id,
    starts_on_turn: String(Number(draft.starts_on_turn) || fallbackTurn),
    duration_turns: draft.duration_turns,
    visibility: draft.visibility,
    source_definition_id: draft.source_definition_id ?? "",
  };
}

/** Draft pre-filled from a library preset. */
export function draftFromDefinition(definition: any, fallbackTurn: number): EffectDraft {
  return {
    title: definition.title,
    body: definition.body ?? "",
    category: definition.category,
    target_type: definition.target_type,
    target_faction_id: "",
    target_player_id: "",
    starts_on_turn: String(definition.default_start_turn ?? fallbackTurn),
    duration_turns: definition.default_duration ? String(definition.default_duration) : "",
    visibility: definition.visibility,
    source_definition_id: definition.id,
  };
}

/** Create one effect — either pre-filled from the library or written from scratch. */
export function EffectComposer({
  eventId,
  currentTurn,
  matchId,
  onCreated,
  value,
  onChange,
  hideSubmit,
  idPrefix,
}: {
  eventId: string;
  currentTurn: number;
  matchId?: string;
  onCreated?: () => void;
  value?: EffectDraft;
  onChange?: (draft: EffectDraft) => void;
  hideSubmit?: boolean;
  idPrefix?: string;
}) {
  const definitions = useDefinitions(eventId);
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);
  const queryClient = useQueryClient();
  const [internal, setInternal] = useState<EffectDraft>(blankEffect(currentTurn + 1));
  const draft = value ?? internal;
  const setDraft = (next: EffectDraft) => (onChange ? onChange(next) : setInternal(next));
  const fieldId = idPrefix ?? matchId ?? "manual";


  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("effects").insert({
        event_id: eventId,
        source_match_id: matchId ?? null,
        source_definition_id: draft.source_definition_id,
        title: draft.title.trim(),
        body: draft.body.trim() || null,
        category: draft.category,
        target_type: draft.target_type,
        target_faction_id: draft.target_faction_id || null,
        target_player_id: draft.target_player_id || null,
        starts_on_turn: Number(draft.starts_on_turn) || currentTurn + 1,
        duration_turns: draft.duration_turns ? Number(draft.duration_turns) : null,
        status: "pending",
        visibility: draft.visibility,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Effect queued as pending.");
      setDraft(blankEffect(currentTurn + 1));
      queryClient.invalidateQueries({ queryKey: ["effects", eventId] });
      onCreated?.();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function applyPreset(id: string) {
    const preset = definitions.data?.find((row) => row.id === id);
    if (!preset) return;
    setDraft(draftFromDefinition(preset, currentTurn + 1));
  }

  return (
    <div
      className="space-y-4 rounded-lg border border-border p-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && !hideSubmit && draft.title.trim() && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          create.mutate();
        }
      }}
    >

      <div className="space-y-2">
        <Label className="text-base">From the library (optional)</Label>
        <Select value={draft.source_definition_id ?? ""} onValueChange={applyPreset}>
          <SelectTrigger className="!h-13 text-lg" aria-label="Effect preset">
            <SelectValue placeholder="Write from scratch" />
          </SelectTrigger>
          <SelectContent>
            {definitions.data?.map((definition) => (
              <SelectItem key={definition.id} value={definition.id} className="text-lg">
                {definition.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label className="text-base" htmlFor={`eff-title-${fieldId}`}>
          Effect title
        </Label>
        <Input
          id={`eff-title-${fieldId}`}
          className="h-13 text-lg"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="Refinery ablaze"
        />
      </div>

      <div className="space-y-2">
        <Label className="text-base" htmlFor={`eff-body-${fieldId}`}>
          Effect text
        </Label>
        <Textarea
          id={`eff-body-${fieldId}`}
          className="min-h-24 text-lg"
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <PickField
          label="Category"
          value={draft.category}
          options={categories}
          onChange={(category) => setDraft({ ...draft, category })}
        />
        <PickField
          label="Target"
          value={draft.target_type}
          options={targetTypes}
          onChange={(target_type) => setDraft({ ...draft, target_type })}
        />
        <div className="space-y-2">
          <Label className="text-base">Faction (optional)</Label>
          <Select
            value={draft.target_faction_id}
            onValueChange={(target_faction_id) => setDraft({ ...draft, target_faction_id })}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Effect faction">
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
            value={draft.target_player_id}
            onValueChange={(target_player_id) => setDraft({ ...draft, target_player_id })}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Effect player">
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
        <PickField
          label="Visibility"
          value={draft.visibility}
          options={visibilities}
          onChange={(visibility) => setDraft({ ...draft, visibility })}
        />
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`eff-start-${fieldId}`}>
              Starts turn
            </Label>
            <Input
              id={`eff-start-${fieldId}`}
              className="h-13 text-lg"
              inputMode="numeric"
              value={draft.starts_on_turn}
              onChange={(e) => setDraft({ ...draft, starts_on_turn: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`eff-dur-${fieldId}`}>
              Duration
            </Label>
            <Input
              id={`eff-dur-${fieldId}`}
              className="h-13 text-lg"
              inputMode="numeric"
              placeholder="∞"
              value={draft.duration_turns}
              onChange={(e) => setDraft({ ...draft, duration_turns: e.target.value })}
            />
          </div>
        </div>
      </div>

      {!hideSubmit && (
        <Button
          type="button"
          size="lg"
          className="h-13 w-full text-lg"
          disabled={create.isPending}
          onClick={() => {
            if (draft.title.trim()) create.mutate();
          }}
        >
          <Plus className="mr-2 size-5" aria-hidden /> Add effect (pending)
        </Button>
      )}
    </div>
  );

}

/** Create one score entry, released immediately or banked for later. */
export function ScoreComposer({
  eventId,
  currentTurn,
  matchId,
  onCreated,
}: {
  eventId: string;
  currentTurn: number;
  matchId?: string;
  onCreated?: () => void;
}) {
  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);
  const queryClient = useQueryClient();
  const [factionId, setFactionId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [points, setPoints] = useState("1");
  const [reason, setReason] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [banked, setBanked] = useState(true);
  const [bypass, setBypass] = useState(false);

  const create = useMutation({
    mutationFn: async () => {
      if (!factionId) throw new Error("Choose a faction for the points.");
      const asked = Number(points) || 0;
      const { data, error } = await supabase.rpc("apply_score_caps", {
        _event_id: eventId,
        _player_id: playerId || (null as unknown as string),
        _faction_id: factionId,
        _points: asked,
        _turn: currentTurn,
        _reason: reason.trim() || (null as unknown as string),
        _visibility: visibility,
        _sealed: false,
        _bypass: bypass,
        _release: !banked,
        _source_match_id: matchId ?? (null as unknown as string),
      });
      if (error) throw error;
      return { asked, result: data as unknown as { written: number; refused: number } };
    },
    onSuccess: ({ asked, result }) => {
      const written = result?.written ?? 0;
      const refused = result?.refused ?? 0;
      if (refused > 0 && written === 0) {
        toast.error(`Nothing awarded — the cap refused all ${asked} points.`);
      } else if (refused > 0) {
        toast.success(`${written} of ${asked} awarded — the cap refused ${refused}.`);
      } else {
        toast.success(banked ? "Points banked." : "Points released.");
      }
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
      queryClient.invalidateQueries({ queryKey: ["cap-usage", eventId] });
      queryClient.invalidateQueries({ queryKey: ["headroom", eventId] });
      onCreated?.();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <form
      className="space-y-4 rounded-lg border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Faction</Label>
          <Select value={factionId} onValueChange={setFactionId}>
            <SelectTrigger className="!h-13 text-lg" aria-label="Score faction">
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
        <div className="space-y-2">
          <Label className="text-base">Player (optional)</Label>
          <Select value={playerId} onValueChange={setPlayerId}>
            <SelectTrigger className="!h-13 text-lg" aria-label="Score player">
              <SelectValue placeholder="Faction-wide" />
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
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`score-points-${matchId ?? "manual"}`}>
            Points
          </Label>
          <Input
            id={`score-points-${matchId ?? "manual"}`}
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
      </div>

      <div className="space-y-2">
        <Label className="text-base" htmlFor={`score-reason-${matchId ?? "manual"}`}>
          Reason
        </Label>
        <Input
          id={`score-reason-${matchId ?? "manual"}`}
          className="h-13 text-lg"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Held the refinery"
        />
      </div>

      <PickField
        label="Release"
        value={banked ? "banked" : "released"}
        options={["banked", "released"]}
        onChange={(value) => setBanked(value === "banked")}
      />

      <label className="flex items-center gap-3 text-lg text-foreground">
        <Checkbox
          checked={bypass}
          onCheckedChange={(checked) => setBypass(checked === true)}
          aria-label="Ignore scoring caps for this entry"
        />
        Ignore scoring caps for this entry
      </label>

      <Button type="submit" size="lg" className="h-13 w-full text-lg">
        <Plus className="mr-2 size-5" aria-hidden /> Add score entry
      </Button>
    </form>
  );
}
