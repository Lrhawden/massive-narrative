import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PickField } from "./EffectLibraryTab";
import { EffectComposer } from "./Consequences";

const statuses = ["pending", "active", "expired", "cancelled"] as const;

export function EffectsTab({ eventId, currentTurn }: { eventId: string; currentTurn: number }) {
  const queryClient = useQueryClient();

  const effects = useQuery({
    queryKey: ["effects", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("effects")
        .select("*, factions:target_faction_id(name), players:target_player_id(display_name)")
        .eq("event_id", eventId)
        .order("starts_on_turn");
      if (error) throw error;
      return data;
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["effects", eventId] });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("effects").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("effects").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <div className="panel p-5">
        <h3 className="text-xl text-foreground">New effect</h3>
        <div className="mt-4">
          <EffectComposer eventId={eventId} currentTurn={currentTurn} />
        </div>
      </div>

      <ul className="space-y-3">
        {effects.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No effects in play.</li>
        )}
        {effects.data?.map((effect: any) => (
          <li key={effect.id} className="panel p-5">
            <p className="text-gothic text-sm text-accent capitalize">
              {effect.category.replace("_", " ")} · {effect.target_type} · {effect.visibility}
            </p>
            <h4 className="mt-1 text-xl text-foreground">{effect.title}</h4>
            {effect.body && <p className="mt-2 text-lg text-muted-foreground">{effect.body}</p>}
            <p className="mt-2 text-base text-muted-foreground">
              Turn {effect.starts_on_turn} ·{" "}
              {effect.duration_turns ? `${effect.duration_turns} turns` : "permanent"}
              {effect.factions?.name ? ` · ${effect.factions.name}` : ""}
              {effect.players?.display_name ? ` · ${effect.players.display_name}` : ""}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div className="w-44">
                <PickField
                  label="Status"
                  value={effect.status}
                  options={statuses}
                  onChange={(status) => setStatus.mutate({ id: effect.id, status })}
                />
              </div>
              <Button
                variant="ghost"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(effect.id)}
                aria-label={`Delete ${effect.title}`}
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
