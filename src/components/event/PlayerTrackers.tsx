import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { TrackerBoard } from "./TrackerBoard";
import { statesOf, usePlayerTrackers, type TrackerItemView, type TrackerView } from "./trackers";

/**
 * The campaign board as a player sees it, plus the one thing they can do with
 * it: ask the DM for a change. Players never write tracker state themselves.
 */
export function PlayerTrackers({
  eventId,
  playerId,
}: {
  eventId: string | null | undefined;
  playerId: string | null | undefined;
}) {
  const queryClient = useQueryClient();
  const trackers = usePlayerTrackers(eventId);
  const [asking, setAsking] = useState<{
    tracker: TrackerView;
    item: TrackerItemView | null;
  } | null>(null);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");

  const mine = useQuery({
    queryKey: ["my-tracker-requests", playerId],
    enabled: Boolean(playerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tracker_requests")
        .select("id, status, review_note, requested_value, created_at, tracker_id, item_id")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });

  const ask = useMutation({
    mutationFn: async () => {
      if (!asking) return;
      const { error } = await supabase.rpc("request_tracker_change", {
        _tracker_id: asking.tracker.id,
        _item_id: (asking.item?.id ?? null) as unknown as string,
        _requested_value: (value.trim() || null) as unknown as string,
        ...(note.trim() ? { _note: note.trim() } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sent to your DM.");
      setAsking(null);
      setValue("");
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["my-tracker-requests", playerId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!trackers.data || trackers.data.length === 0) return null;

  const pending = (mine.data ?? []).filter((row) => row.status === "pending");
  const reviewed = (mine.data ?? []).filter((row) => row.status !== "pending").slice(0, 3);
  const states = asking ? statesOf(asking.tracker) : [];

  return (
    <section className="mt-10">
      <h2 className="text-2xl text-foreground">The Board</h2>
      <div className="mt-4">
        <TrackerBoard
          trackers={trackers.data}
          actionLabel="Ask the DM"
          onItemAction={(tracker, item) => {
            setAsking({ tracker, item });
            setValue(statesOf(tracker)[0]?.key ?? "");
            setNote("");
          }}
          onCounterAction={(tracker) => {
            setAsking({ tracker, item: null });
            setValue("1");
            setNote("");
          }}
        />
      </div>

      {asking && (
        <div className="panel mt-4 p-5">
          <h3 className="text-xl text-foreground">
            {asking.item ? asking.item.label : asking.tracker.name}
          </h3>
          <p className="mt-1 text-base text-muted-foreground">
            Your DM decides — nothing changes until they approve it.
          </p>
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label className="text-base">{asking.item ? "Change it to" : "Add this many"}</Label>
              {asking.item ? (
                <Select value={value} onValueChange={setValue}>
                  <SelectTrigger className="h-13 text-lg">
                    <SelectValue placeholder="Choose" />
                  </SelectTrigger>
                  <SelectContent>
                    {states.map((state) => (
                      <SelectItem key={state.key} value={state.key} className="text-lg">
                        {state.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  className="h-13 text-lg"
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              )}
            </div>
            <div className="space-y-2">
              <Label className="text-base">What happened</Label>
              <Input
                className="h-13 text-lg"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="We broke the seal in the third battle"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                className="h-13 flex-1 text-lg"
                disabled={ask.isPending}
                onClick={() => ask.mutate()}
              >
                Send to my DM
              </Button>
              <Button
                variant="outline"
                className="h-13 text-lg"
                onClick={() => setAsking(null)}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {(pending.length > 0 || reviewed.length > 0) && (
        <ul className="mt-4 space-y-2 text-base text-muted-foreground">
          {pending.map((row) => (
            <li key={row.id}>Waiting on your DM: {row.requested_value ?? "change"}</li>
          ))}
          {reviewed.map((row) => (
            <li key={row.id}>
              {row.status === "approved" ? "Approved" : "Turned down"}
              {row.review_note && ` — ${row.review_note}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
