import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";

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

import { statesOf } from "./trackers";

/** Player-submitted tracker changes, waiting on a DM. */
export function TrackerRequestsQueue({ eventId }: { eventId: string }) {
  const queue = useQuery({
    queryKey: ["tracker-requests", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tracker_requests")
        .select(
          "id, requested_value, note, turn, created_at, item_id, tracker_id, players(display_name, factions(name)), trackers(name, kind, states), tracker_items(label)",
        )
        .eq("event_id", eventId)
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  if (queue.data?.length === 0) {
    return <p className="text-lg text-muted-foreground">No tracker requests waiting.</p>;
  }

  return (
    <div className="space-y-4">
      {queue.data?.map((request) => (
        <RequestCard key={request.id} eventId={eventId} request={request as any} />
      ))}
    </div>
  );
}

function RequestCard({ eventId, request }: { eventId: string; request: any }) {
  const queryClient = useQueryClient();
  const tracker = request.trackers ?? {};
  const states = statesOf({ states: tracker.states });
  const [value, setValue] = useState<string>(
    request.requested_value ?? (request.item_id ? (states[0]?.key ?? "") : "1"),
  );
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["tracker-requests", eventId] });
    queryClient.invalidateQueries({ queryKey: ["approval-count", eventId] });
    queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });
    queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
  };

  const approve = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("approve_tracker_request", {
        _request_id: request.id,
        ...(value ? { _value: value } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Applied to the board.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reject = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reject_tracker_request", {
        _request_id: request.id,
        ...(note.trim() ? { _note: note.trim() } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sent back to the player.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <section className="panel p-5">
      <p className="text-gothic text-sm text-accent">
        {tracker.name} · Turn {request.turn}
      </p>
      <h4 className="mt-1 text-xl text-foreground">
        {request.tracker_items?.label ?? "Counter change"}
      </h4>
      <p className="mt-1 text-lg text-muted-foreground">
        {request.players?.display_name}
        {request.players?.factions?.name && ` · ${request.players.factions.name}`}
      </p>
      {request.note && <p className="mt-2 text-lg text-foreground">“{request.note}”</p>}

      <div className="mt-4 max-w-xs space-y-2">
        <Label className="text-base">{request.item_id ? "Set state to" : "Add this many"}</Label>
        {request.item_id ? (
          <Select value={value} onValueChange={setValue}>
            <SelectTrigger className="h-13 text-lg">
              <SelectValue placeholder="Choose a state" />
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

      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          className="h-13 flex-1 text-lg"
          disabled={approve.isPending}
          onClick={() => approve.mutate()}
        >
          <Check className="mr-2 size-5" aria-hidden /> Approve and apply
        </Button>
        <Button
          variant="outline"
          className="h-13 text-lg text-destructive"
          onClick={() => setRejecting((open) => !open)}
        >
          <X className="mr-2 size-5" aria-hidden /> Reject
        </Button>
      </div>

      {rejecting && (
        <div className="mt-4 space-y-2">
          <Label className="text-base">Reason</Label>
          <Input
            className="h-13 text-lg"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Not what the battle showed"
          />
          <Button
            variant="outline"
            className="h-13 w-full text-lg text-destructive"
            disabled={reject.isPending}
            onClick={() => reject.mutate()}
          >
            Send back to the player
          </Button>
        </div>
      )}
    </section>
  );
}
