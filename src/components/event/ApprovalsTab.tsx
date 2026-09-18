import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PickField, useDefinitions } from "./EffectLibraryTab";
import {
  EffectComposer,
  ScoreComposer,
  draftFromDefinition,
  effectDraftToPayload,
  type EffectDraft,
} from "./Consequences";
import { ClaimsQueue } from "./ClaimsQueue";
import { TrackerRequestsQueue } from "./TrackerRequestsQueue";
import { matchOutcomeKey, triggerMatches } from "./triggers";

type Proposal = { key: string; title: string; checked: boolean; draft: EffectDraft };

const outcomes = ["win", "loss", "draw"] as const;


export function ApprovalsTab({
  eventId,
  currentTurn,
}: {
  eventId: string;
  currentTurn: number;
}) {
  const queue = useQuery({
    queryKey: ["approvals", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("results")
        .select(
          "id, notes, status, created_at, match_id, matches!inner(id, name, mission, status, event_id, system_id, game_systems(name), match_participants(id, role, outcome, players(display_name)))",
        )
        .eq("status", "pending")
        .eq("matches.event_id", eventId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="space-y-10">
      <section>
        <h3 className="text-2xl text-foreground">Match results</h3>
        <div className="mt-4 space-y-6">
          {queue.data?.length === 0 && (
            <p className="text-lg text-muted-foreground">Nothing waiting for approval.</p>
          )}
          {queue.data?.map((result) => (
            <ResultCard
              key={result.id}
              result={result}
              eventId={eventId}
              currentTurn={currentTurn}
            />
          ))}
        </div>
      </section>

      <section>
        <h3 className="text-2xl text-foreground">Objective claims</h3>
        <div className="mt-4">
          <ClaimsQueue eventId={eventId} currentTurn={currentTurn} />
        </div>
      </section>

      <section>
        <h3 className="text-2xl text-foreground">Tracker requests</h3>
        <div className="mt-4">
          <TrackerRequestsQueue eventId={eventId} />
        </div>
      </section>
    </div>
  );
}


function ResultCard({
  result,
  eventId,
  currentTurn,
}: {
  result: any;
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const definitions = useDefinitions(eventId);
  const [notes, setNotes] = useState<string>(result.notes ?? "");
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [approved, setApproved] = useState(false);
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["approvals", eventId] });
    queryClient.invalidateQueries({ queryKey: ["matches", eventId] });
    queryClient.invalidateQueries({ queryKey: ["approval-count", eventId] });
    queryClient.invalidateQueries({ queryKey: ["effects", eventId] });
  };

  const match = result.matches;
  const outcome = matchOutcomeKey(match?.match_participants);

  const triggered = (definitions.data ?? []).filter((definition: any) =>
    triggerMatches(definition, { id: result.match_id, system_id: match?.system_id ?? null }, outcome),
  );

  // Build the proposal list once the presets have loaded, keeping DM edits.
  const currentProposals: Proposal[] =
    proposals ??
    triggered.map((definition: any) => ({
      key: definition.id,
      title: definition.title,
      checked: true,
      draft: draftFromDefinition(definition, currentTurn + 1),
    }));

  function updateProposals(next: Proposal[]) {
    setProposals(next);
  }

  const setOutcome = useMutation({
    mutationFn: async ({ id, outcome: next }: { id: string; outcome: string }) => {
      const { error } = await supabase.from("match_participants").update({ outcome: next }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      setProposals(null);
      queryClient.invalidateQueries({ queryKey: ["approvals", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const approve = useMutation({
    mutationFn: async (withConsequences: boolean) => {
      const effects = withConsequences
        ? currentProposals
            .filter((proposal) => proposal.checked && proposal.draft.title.trim())
            .map((proposal) => effectDraftToPayload(proposal.draft, currentTurn + 1))
        : [];
      const { error } = await supabase.rpc("approve_result", {
        _result_id: result.id,
        _notes: notes.trim(),
        _effects: effects as any,
      });
      if (error) throw error;
      return effects.length;
    },
    onSuccess: (count) => {
      setApproved(true);
      toast.success(
        count > 0
          ? `Result approved and ${count} effect${count === 1 ? "" : "s"} queued.`
          : "Result approved. Add any consequences below.",
      );
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reject = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("results")
        .update({ status: "rejected", reject_reason: rejectReason.trim() || null })
        .eq("id", result.id);
      if (error) throw error;
      const { error: matchError } = await supabase
        .from("matches")
        .update({ status: "rejected" })
        .eq("id", result.match_id);
      if (matchError) throw matchError;
    },
    onSuccess: () => {
      toast.success("Sent back to the players.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });



  if (approved) {
    return (
      <section className="panel p-5">
        <p className="text-gothic text-sm text-accent">Apply consequences</p>
        <h3 className="mt-1 text-xl text-foreground">{match?.name}</h3>
        <p className="mt-2 text-base text-muted-foreground">
          Add as many effects and score entries as the battle deserves. Effects stay pending until
          their turn.
        </p>
        <div className="mt-5 space-y-6">
          <div>
            <h4 className="text-lg text-foreground">Effects</h4>
            <div className="mt-3">
              <EffectComposer
                eventId={eventId}
                currentTurn={currentTurn}
                matchId={result.match_id}
              />
            </div>
          </div>
          <div>
            <h4 className="text-lg text-foreground">Score</h4>
            <div className="mt-3">
              <ScoreComposer eventId={eventId} currentTurn={currentTurn} matchId={result.match_id} />
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          className="mt-6 h-13 w-full text-lg"
          onClick={() => {
            setApproved(false);
            invalidate();
          }}
        >
          Done with this match
        </Button>
      </section>
    );
  }

  return (
    <section className="panel p-5">
      <p className="text-gothic text-sm text-accent">
        {match?.game_systems?.name ?? "Game system TBC"}
      </p>
      <h3 className="mt-1 text-xl text-foreground">{match?.name}</h3>
      {match?.mission && (
        <p className="mt-1 text-lg text-muted-foreground">Mission: {match.mission}</p>
      )}

      <ul className="mt-4 space-y-3">
        {match?.match_participants?.map((participant: any) => (
          <li key={participant.id} className="flex flex-wrap items-end gap-3">
            <span className="flex-1 text-lg text-foreground">
              {participant.players?.display_name ?? "Participant"}{" "}
              <span className="text-muted-foreground">({participant.role})</span>
            </span>
            <div className="w-40">
              <PickField
                label="Outcome"
                value={participant.outcome ?? "draw"}
                options={outcomes}
                onChange={(outcome) => setOutcome.mutate({ id: participant.id, outcome })}
              />
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-2">
        <Label htmlFor={`notes-${result.id}`} className="text-base">
          Player notes (amend before approving)
        </Label>
        <Textarea
          id={`notes-${result.id}`}
          className="min-h-28 text-lg"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>

      {currentProposals.length > 0 && (
        <div className="mt-5 space-y-3 rounded-lg border border-border p-4">
          <p className="text-gothic text-sm text-accent">Proposed consequences</p>
          <p className="text-base text-muted-foreground">
            Triggered by this result. Untick anything you don't want.
          </p>
          {currentProposals.map((proposal, index) => (
            <div key={proposal.key} className="space-y-3 border-t border-border pt-3">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  id={`prop-${result.id}-${proposal.key}`}
                  className="size-5"
                  checked={proposal.checked}
                  onChange={(e) => {
                    const next = currentProposals.map((row, i) =>
                      i === index ? { ...row, checked: e.target.checked } : row,
                    );
                    updateProposals(next);
                  }}
                />
                <Label
                  htmlFor={`prop-${result.id}-${proposal.key}`}
                  className="flex-1 text-lg text-foreground"
                >
                  {proposal.draft.title || proposal.title}
                </Label>
                <Button
                  variant="outline"
                  className="h-11 text-base"
                  onClick={() =>
                    setEditingKey(editingKey === proposal.key ? null : proposal.key)
                  }
                >
                  {editingKey === proposal.key ? "Close" : "Edit"}
                </Button>
              </div>
              {editingKey === proposal.key && (
                <EffectComposer
                  eventId={eventId}
                  currentTurn={currentTurn}
                  matchId={result.match_id}
                  idPrefix={`${result.id}-${proposal.key}`}
                  hideSubmit
                  value={proposal.draft}
                  onChange={(draft) =>
                    updateProposals(
                      currentProposals.map((row, i) => (i === index ? { ...row, draft } : row)),
                    )
                  }
                />
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        <Button
          className="h-13 flex-1 text-lg"
          disabled={approve.isPending}
          onClick={() => approve.mutate(true)}
        >
          <Check className="mr-2 size-5" aria-hidden />{" "}
          {currentProposals.some((p) => p.checked) ? "Approve and apply" : "Approve"}
        </Button>
        <Button
          variant="outline"
          className="h-13 text-lg text-destructive"
          onClick={() => setRejecting((value) => !value)}
        >
          <X className="mr-2 size-5" aria-hidden /> Reject
        </Button>
      </div>

      {currentProposals.length > 0 && (
        <Button
          variant="ghost"
          className="mt-3 h-12 w-full text-base"
          disabled={approve.isPending}
          onClick={() => approve.mutate(false)}
        >
          Approve without consequences
        </Button>
      )}


      {rejecting && (
        <div className="mt-4 space-y-2">
          <Label htmlFor={`reject-${result.id}`} className="text-base">
            Reason
          </Label>
          <Input
            id={`reject-${result.id}`}
            className="h-13 text-lg"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Outcomes don't match the mission"
          />
          <Button
            variant="outline"
            className="h-13 w-full text-lg text-destructive"
            onClick={() => reject.mutate()}
          >
            Send back to players
          </Button>
        </div>
      )}
    </section>
  );
}
