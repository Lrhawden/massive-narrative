import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { claimLimitLabels } from "./claims";
import { awardPreview, usePlayerHeadroom } from "./caps";

type ClaimRow = {
  id: string;
  claimed_on_turn: number;
  notes: string | null;
  created_at: string;
  objective_id: string;
  player_id: string;
  objectives: {
    id: string;
    title: string;
    points: number;
    visibility: string;
    claim_limit: string;
  } | null;
  players: {
    display_name: string;
    factions: { name: string; colour: string } | null;
  } | null;
};

export function ClaimsQueue({ eventId, currentTurn }: { eventId: string; currentTurn: number }) {
  const queryClient = useQueryClient();

  const claims = useQuery({
    queryKey: ["claims", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("objective_claims")
        .select(
          "id, claimed_on_turn, notes, created_at, objective_id, player_id, objectives(id, title, points, visibility, claim_limit), players(display_name, factions(name, colour))",
        )
        .eq("event_id", eventId)
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as ClaimRow[];
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["claims", eventId] });
    queryClient.invalidateQueries({ queryKey: ["approval-count", eventId] });
    queryClient.invalidateQueries({ queryKey: ["objectives", eventId] });
    queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
    queryClient.invalidateQueries({ queryKey: ["cap-usage", eventId] });
    queryClient.invalidateQueries({ queryKey: ["headroom", eventId] });
  };

  const approveAll = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        const { error } = await supabase.rpc("approve_objective_claim", { _claim_id: id });
        if (error) throw error;
      }
      return ids.length;
    },
    onSuccess: (count) => {
      toast.success(`Approved ${count} claim${count === 1 ? "" : "s"}. Points are banked.`);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rows = claims.data ?? [];
  if (rows.length === 0) {
    return <p className="text-lg text-muted-foreground">No objective claims waiting.</p>;
  }

  // Group by objective so a DM can clear a whole objective in one go.
  const groups = new Map<string, ClaimRow[]>();
  for (const row of rows) {
    const list = groups.get(row.objective_id) ?? [];
    list.push(row);
    groups.set(row.objective_id, list);
  }

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([objectiveId, group]) => (
        <section key={objectiveId} className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h4 className="text-xl text-foreground">
                {group[0]?.objectives?.title ?? "Objective"}
              </h4>
              <p className="text-base text-muted-foreground">
                {group[0]?.objectives?.points ?? 0} pts ·{" "}
                {claimLimitLabels[group[0]?.objectives?.claim_limit ?? ""] ?? ""} ·{" "}
                {group.length} claim{group.length === 1 ? "" : "s"}
              </p>
            </div>
            {group.length > 1 && (
              <Button
                variant="outline"
                className="h-12 text-base"
                disabled={approveAll.isPending}
                onClick={() => {
                  const names = group
                    .map((row) => row.players?.display_name ?? "player")
                    .join(", ");
                  if (
                    window.confirm(
                      `Approve all ${group.length} claims on "${group[0]?.objectives?.title}"?\n\n${names}`,
                    )
                  ) {
                    approveAll.mutate(group.map((row) => row.id));
                  }
                }}
              >
                Approve all
              </Button>
            )}
          </div>
          {group.map((claim) => (
            <ClaimCard
              key={claim.id}
              claim={claim}
              eventId={eventId}
              currentTurn={currentTurn}
              onDone={invalidate}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

function ClaimCard({
  claim,
  eventId,
  currentTurn,
  onDone,
}: {
  claim: ClaimRow;
  eventId: string;
  currentTurn: number;
  onDone: () => void;
}) {
  const defaultPoints = String(claim.objectives?.points ?? 0);
  const [points, setPoints] = useState(defaultPoints);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  const headroom = usePlayerHeadroom(eventId, claim.player_id, currentTurn);
  const preview = awardPreview(
    headroom.data,
    Number(points) || 0,
    claim.players?.display_name ?? "This player",
  );

  const approve = useMutation({
    mutationFn: async () => {
      const amended = Number(points);
      const { data, error } = await supabase.rpc("approve_objective_claim", {
        _claim_id: claim.id,
        ...(Number.isFinite(amended) ? { _points: amended } : {}),
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (result: any) => {
      const written = result?.points ?? 0;
      const refused = result?.refused ?? 0;
      if (refused > 0 && written === 0) {
        toast.success("Claim approved. The cap refused the points, so nothing was added.");
      } else if (refused > 0) {
        toast.success(`Claim approved. ${written} awarded, ${refused} refused by the cap.`);
      } else {
        toast.success("Claim approved. Points are banked until the next turn.");
      }
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reject = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reject_objective_claim", {
        _claim_id: claim.id,
        ...(note.trim() ? { _note: note.trim() } : {}),
      });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Claim sent back to the player.");
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const faction = claim.players?.factions;

  return (
    <article className="panel p-5">
      <p className="text-gothic text-sm text-accent">
        {claim.players?.display_name ?? "Player"}
        {faction && (
          <span style={{ color: faction.colour }}> · {faction.name}</span>
        )}
        <span className="text-muted-foreground"> · turn {claim.claimed_on_turn}</span>
      </p>
      {claim.notes && <p className="mt-2 text-lg text-muted-foreground">{claim.notes}</p>}
      {preview && <p className="mt-2 text-base text-accent">{preview}</p>}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="w-28 space-y-2">
          <Label htmlFor={`points-${claim.id}`} className="text-base">
            Points
          </Label>
          <Input
            id={`points-${claim.id}`}
            className="h-13 text-lg"
            inputMode="numeric"
            value={points}
            onChange={(e) => setPoints(e.target.value)}
          />
        </div>
        <Button
          className="h-13 flex-1 text-lg"
          disabled={approve.isPending}
          onClick={() => approve.mutate()}
        >
          <Check className="mr-2 size-5" aria-hidden />
          {points === defaultPoints ? "Approve" : "Approve with amended points"}
        </Button>
        <Button
          variant="outline"
          className="h-13 text-lg text-destructive"
          onClick={() => setRejecting((value) => !value)}
        >
          <X className="mr-2 size-5" aria-hidden /> Reject
        </Button>
      </div>

      {rejecting && (
        <div className="mt-4 space-y-2">
          <Label htmlFor={`claim-note-${claim.id}`} className="text-base">
            Reason for the player
          </Label>
          <Input
            id={`claim-note-${claim.id}`}
            className="h-13 text-lg"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="The refinery was still contested at the end of turn"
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
    </article>
  );
}
