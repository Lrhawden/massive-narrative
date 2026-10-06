import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Crown, Loader2, Undo2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CollapsiblePanel } from "./CollapsiblePanel";
import { AutoCheckNote } from "./AutoCheckNote";
import { useEventFactions } from "./hooks";
import { statesOf } from "./trackers";
import {
  evaluateAutoCheck,
  tierNames,
  useDraftPosts,
  useEventConclusion,
  useVictoryConditions,
  type TrackerMeta,
  type VictoryCondition,
} from "./victory";

export function OutcomesPanel({
  eventId,
  currentTurn,
}: {
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const conditions = useVictoryConditions(eventId);
  const conclusion = useEventConclusion(eventId);
  const factions = useEventFactions(eventId);
  const posts = useDraftPosts(eventId);
  const [chosen, setChosen] = useState<VictoryCondition | null>(null);

  const trackers = useQuery({
    queryKey: ["victory-trackers", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trackers")
        .select("id, name, states, tracker_items(state)")
        .eq("event_id", eventId);
      if (error) throw error;
      return (data ?? []).map((row: any) => ({
        name: row.name as string,
        items: (row.tracker_items ?? []) as { state: string }[],
        stateKeys: statesOf(row).map((state) => state.key),
      }));
    },
  });

  const trackerMetas: TrackerMeta[] = (trackers.data ?? []).map((row) => ({
    name: row.name,
    stateKeys: row.stateKeys,
    itemCount: row.items.length,
  }));

  const standings = useQuery({
    queryKey: ["victory-standings", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("score_events")
        .select("points, faction_id, released_on_turn")
        .eq("event_id", eventId);
      if (error) throw error;
      return data ?? [];
    },
  });

  // Staff-only panel: totals include banked (unreleased) rows so the final
  // turn and end-of-game secrets are visible before Declare.
  const tally = (factions.data ?? []).map((faction) => {
    const rows = (standings.data ?? []).filter((row: any) => row.faction_id === faction.id);
    const sum = (list: any[]) => list.reduce((acc, row) => acc + (row.points ?? 0), 0);
    return {
      name: faction.name,
      total: sum(rows),
      banked: sum(rows.filter((row: any) => row.released_on_turn === null)),
    };
  });


  const declare = useMutation({
    mutationFn: async (conditionId: string) => {
      const { data, error } = await supabase.rpc("declare_outcome", {
        _event_id: eventId,
        _condition_id: conditionId,
      });
      if (error) throw error;
      return data as unknown as { fired: { title: string }[] };
    },
    onSuccess: (data) => {
      setChosen(null);
      toast.success(`Outcome declared · ${data.fired?.length ?? 0} dispatches firing.`);
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rescind = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("rescind_outcome", { _event_id: eventId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Outcome rescinded — the game is open again.");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const declaredId = conclusion.data?.outcome_condition_id ?? null;
  const declared = conditions.data?.find((row) => row.id === declaredId) ?? null;
  const enabled = (conditions.data ?? []).filter((row) => row.enabled);

  return (
    <CollapsiblePanel title="Outcomes">
      {tally.length > 0 && (
        <ul className="mb-4 space-y-1">
          {tally.map((row) => (
            <li key={row.name} className="flex items-baseline justify-between gap-3 text-lg">
              <span className="text-foreground">{row.name}</span>
              <span className="text-foreground">
                {row.total}
                {row.banked > 0 && (
                  <span className="ml-2 text-base text-muted-foreground">
                    incl. {row.banked} banked
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      {declared ? (
        <div className="space-y-4">
          <p className="text-gothic text-3xl text-accent">{tierNames[declared.tier]}</p>
          <p className="text-xl text-foreground">
            {declared.name}
            {conclusion.data?.outcome_turn !== null &&
              ` · declared on turn ${conclusion.data?.outcome_turn}`}
          </p>
          {declared.flavour && <p className="text-lg text-muted-foreground">{declared.flavour}</p>}
          <Button
            variant="outline"
            className="h-13 w-full text-lg"
            disabled={rescind.isPending}
            onClick={() => rescind.mutate()}
          >
            {rescind.isPending ? (
              <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
            ) : (
              <Undo2 className="mr-2 size-5" aria-hidden />
            )}
            Rescind this outcome
          </Button>
        </div>
      ) : (
        <ul className="space-y-4">
          {enabled.length === 0 && (
            <li className="text-lg text-muted-foreground">
              No victory conditions are ready. Write them on the Victory tab.
            </li>
          )}
          {enabled.map((row) => {
            const met = evaluateAutoCheck(row.auto_check, {
              trackers: trackers.data ?? [],
              standings: tally,
            });
            const early = row.check_from_turn !== null && currentTurn < row.check_from_turn;
            return (
              <li key={row.id} className="space-y-2 rounded-md border border-border p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xl text-foreground">{row.name}</span>
                  <span className="flex items-center gap-2">
                    {met === true && (
                      <span className="text-gothic rounded-full bg-accent px-3 py-0.5 text-sm text-accent-foreground">
                        Looks met
                      </span>
                    )}
                    <span className="text-gothic text-base text-accent">{tierNames[row.tier]}</span>
                  </span>
                </div>
                <p className="text-base text-muted-foreground">
                  {(factions.data ?? []).find((faction) => faction.id === row.winner_faction_id)
                    ?.name ?? "No winner"}
                  {early && ` · not normally checkable until turn ${row.check_from_turn}`}
                  {row.auto_check != null && " · "}
                  <AutoCheckNote check={row.auto_check} trackers={trackerMetas} />
                </p>
                <Button className="h-13 w-full text-lg" onClick={() => setChosen(row)}>
                  <Crown className="mr-2 size-5" aria-hidden /> Declare {row.name}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={Boolean(chosen)} onOpenChange={(open) => !open && setChosen(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">Declare {chosen?.name}?</DialogTitle>
            <DialogDescription className="text-base">
              The campaign locks: no further turns can be advanced until you rescind this.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-lg">
            <p className="text-foreground">
              {tierNames[chosen?.tier ?? "major"]} ·{" "}
              {(factions.data ?? []).find(
                (faction) => faction.id === chosen?.winner_faction_id,
              )?.name ?? "No winner"}
            </p>
            <div>
              <p className="text-gothic text-sm text-accent">
                Dispatches firing, {chosen?.post_delay_seconds ?? 0}s apart
              </p>
              <ol className="mt-1 space-y-1">
                {(chosen?.post_ids ?? []).map((id, position) => (
                  <li key={id} className="text-foreground">
                    {position + 1} ·{" "}
                    {(posts.data ?? []).find((post: any) => post.id === id)?.title ??
                      "Missing dispatch"}
                  </li>
                ))}
                {(chosen?.post_ids?.length ?? 0) === 0 && (
                  <li className="text-muted-foreground">Nothing linked — only the result shows.</li>
                )}
              </ol>
            </div>
            {chosen?.check_from_turn !== null &&
              chosen?.check_from_turn !== undefined &&
              currentTurn < chosen.check_from_turn && (
                <p className="text-primary">
                  This is early: it is written for turn {chosen.check_from_turn} and you are on turn{" "}
                  {currentTurn}. Confirming overrides that.
                </p>
              )}
          </div>

          <DialogFooter className="gap-3">
            <Button variant="outline" className="h-13 text-lg" onClick={() => setChosen(null)}>
              Cancel
            </Button>
            <Button
              className="h-13 text-lg"
              disabled={declare.isPending}
              onClick={() => chosen && declare.mutate(chosen.id)}
            >
              {declare.isPending && <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />}
              Declare and fire
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CollapsiblePanel>
  );
}
