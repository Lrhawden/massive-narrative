import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, RotateCcw } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CollapsiblePanel } from "./CollapsiblePanel";

export function RestartEvent({ eventId }: { eventId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");

  const event = useQuery({
    queryKey: ["restart-source", eventId],
    queryFn: async () => {
      const [{ data: row, error }, { count }] = await Promise.all([
        supabase.from("events").select("name").eq("id", eventId).single(),
        supabase
          .from("players")
          .select("id", { count: "exact", head: true })
          .eq("event_id", eventId),
      ]);
      if (error) throw error;
      return { name: row.name as string, players: count ?? 0 };
    },
  });

  useEffect(() => {
    if (event.data && !name) setName(`${event.data.name} (replay)`);
  }, [event.data, name]);

  const restart = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Name the replay.");
      const { data, error } = await supabase.rpc("restart_event", {
        _source_id: eventId,
        _name: name.trim(),
      });
      if (error) throw error;
      return data as unknown as string;
    },
    onSuccess: (newId) => {
      toast.success("Fresh run created — hand out the new codes.");
      queryClient.invalidateQueries({ queryKey: ["events"] });
      navigate({ to: "/events/$eventId", params: { eventId: newId }, search: { tab: "players" } });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <CollapsiblePanel title="Restart / replay">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          restart.mutate();
        }}
      >
        <p className="text-base text-muted-foreground">
          Starts a brand new run at turn 0 from everything you built here — factions, game
          systems, senders, media, dispatches, objectives, trackers, house rules and victory
          conditions — plus your{" "}
          {event.data ? `${event.data.players} player${event.data.players === 1 ? "" : "s"}` : "players"}{" "}
          and their warlord portraits. This campaign stays exactly as it is, with its scores,
          results and photos kept as a record.
        </p>
        <p className="text-base text-muted-foreground">
          Each player gets a fresh login code to hand out, since a code can only belong to one
          campaign.
        </p>

        <div className="space-y-2">
          <Label htmlFor="restart-name" className="text-base">
            Name for the new run
          </Label>
          <Input
            id="restart-name"
            className="h-13 text-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Siege of Vraks (replay)"
          />
        </div>

        <Button type="submit" className="h-14 w-full text-lg sm:w-auto" disabled={restart.isPending}>
          {restart.isPending ? (
            <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
          ) : (
            <RotateCcw className="mr-2 size-5" aria-hidden />
          )}
          {restart.isPending ? "Setting up…" : "Restart and replay"}
        </Button>
      </form>
    </CollapsiblePanel>
  );
}
