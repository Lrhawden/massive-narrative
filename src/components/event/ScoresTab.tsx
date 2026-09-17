import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ScoreComposer } from "./Consequences";
import { useEventFactions } from "./hooks";
import { useCapUsage } from "./caps";

export function ScoresTab({ eventId, currentTurn }: { eventId: string; currentTurn: number }) {
  const queryClient = useQueryClient();
  const factions = useEventFactions(eventId);
  const usage = useCapUsage(eventId);

  const scores = useQuery({
    queryKey: ["scores", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("score_events")
        .select("*, factions(name, colour), players(display_name)")
        .eq("event_id", eventId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
    queryClient.invalidateQueries({ queryKey: ["cap-usage", eventId] });
    queryClient.invalidateQueries({ queryKey: ["headroom", eventId] });
  };

  const totalRefused = (usage.data?.rows ?? []).reduce((sum, row) => sum + row.refused, 0);

  const release = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("score_events")
        .update({ released_on_turn: currentTurn })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("score_events").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const tallies = (factions.data ?? []).map((faction) => {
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
  });

  return (
    <div className="space-y-6">
      <div className="panel p-5">
        <h3 className="text-xl text-foreground">Faction tally</h3>
        <ul className="mt-4 space-y-2">
          {tallies.length === 0 && <li className="text-lg text-muted-foreground">No factions.</li>}
          {tallies.map((faction) => (
            <li key={faction.id} className="flex items-center gap-4">
              <span
                className="size-6 shrink-0 rounded-full border border-border"
                style={{ backgroundColor: faction.colour }}
                aria-hidden
              />
              <span className="flex-1 text-lg text-foreground">{faction.name}</span>
              <span className="text-gothic text-xl text-accent">{faction.released}</span>
              <span className="text-base text-muted-foreground">+{faction.banked} banked</span>
            </li>
          ))}
        </ul>
        {totalRefused > 0 && (
          <p className="mt-4 text-base text-muted-foreground">
            {totalRefused} point{totalRefused === 1 ? "" : "s"} refused so far by the scoring caps.
          </p>
        )}
      </div>

      <div className="panel p-5">
        <h3 className="text-xl text-foreground">Add score</h3>
        <div className="mt-4">
          <ScoreComposer eventId={eventId} currentTurn={currentTurn} />
        </div>
      </div>

      <ul className="space-y-3">
        {scores.data?.map((row) => (
          <li key={row.id} className="panel flex flex-wrap items-center gap-3 p-4">
            <span className="text-gothic text-xl text-accent">{row.points}</span>
            <span className="flex-1 text-lg text-foreground">
              {row.sealed && (
                <span className="text-gothic mr-2 text-base tracking-widest text-accent">
                  SEALED
                </span>
              )}
              {row.factions?.name ?? "—"}
              {row.players?.display_name ? ` · ${row.players.display_name}` : ""}
              {row.reason ? ` — ${row.reason}` : ""}
            </span>
            {row.cap_applied === "partial" && row.requested_points !== null && (
              <span className="text-base text-muted-foreground">
                capped from {row.requested_points}
              </span>
            )}
            <span className="text-base text-muted-foreground">
              {row.released_on_turn === null
                ? "banked (hidden)"
                : `released turn ${row.released_on_turn}`}
            </span>
            {row.released_on_turn === null && (
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => release.mutate(row.id)}
              >
                Release
              </Button>
            )}
            <Button
              variant="ghost"
              className="h-12 text-destructive"
              onClick={() => remove.mutate(row.id)}
              aria-label="Delete score entry"
            >
              <Trash2 className="size-5" aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
