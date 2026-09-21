import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronsRight, Crown, Flag, Loader2, Undo2 } from "lucide-react";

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
import { useEventConclusion } from "./victory";

type Preview = {
  next_turn: number;
  activating: { id: string; title: string }[];
  expiring: { id: string; title: string }[];
  posts: { id: string; title: string }[];
  banked_points: number;
  banked_rows: number;
};

export function TurnControl({ eventId, currentTurn }: { eventId: string; currentTurn: number }) {
  const queryClient = useQueryClient();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmFinal, setConfirmFinal] = useState(false);
  const conclusion = useEventConclusion(eventId);

  function refreshAll() {
    queryClient.invalidateQueries();
  }

  const callFinal = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("call_final_turn", { _event_id: eventId });
      if (error) throw error;
    },
    onSuccess: () => {
      setConfirmFinal(false);
      toast.success("Final turn called.");
      refreshAll();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const cancelFinal = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_final_turn", { _event_id: eventId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Final turn cancelled — the campaign runs on.");
      refreshAll();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const openPreview = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("preview_advance_turn", { _event_id: eventId });
      if (error) throw error;
      return data as unknown as Preview;
    },
    onSuccess: (data) => setPreview(data),
    onError: (error: Error) => toast.error(error.message),
  });

  const advance = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("advance_turn", { _event_id: eventId });
      if (error) throw error;
      return data as unknown as { turn: number };
    },
    onSuccess: (data) => {
      setPreview(null);
      toast.success(`Turn ${data.turn} begins.`);
      refreshAll();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const undo = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("undo_turn", { _event_id: eventId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Last turn reversed.");
      refreshAll();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const finalTurnCalled = conclusion.data?.final_turn !== null && conclusion.data?.final_turn !== undefined;
  const concluded = Boolean(conclusion.data?.outcome_condition_id);

  return (
    <CollapsiblePanel title={`Current turn · ${currentTurn}`} className="p-6">
      <p className="text-gothic text-6xl leading-none text-accent">{currentTurn}</p>

      {finalTurnCalled && !concluded && (
        <p className="text-gothic mt-3 rounded-md bg-primary px-3 py-2 text-center text-xl tracking-widest text-primary-foreground">
          FINAL TURN
        </p>
      )}
      {concluded && (
        <p className="text-gothic mt-3 text-xl text-accent">This game has concluded.</p>
      )}

      <div className="mt-5 flex flex-col gap-3">
        {concluded ? null : finalTurnCalled ? (
          <>
            <Button
              className="h-16 w-full text-xl"
              onClick={() => {
                document
                  .getElementById("outcomes-panel")
                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            >
              <Crown className="mr-2 size-6" aria-hidden /> Declare Outcome
            </Button>
            <Button
              variant="outline"
              className="h-14 w-full text-lg"
              disabled={cancelFinal.isPending}
              onClick={() => cancelFinal.mutate()}
            >
              {cancelFinal.isPending && (
                <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
              )}
              Cancel final turn
            </Button>
          </>
        ) : (
          <>
            <Button
              className="h-16 w-full text-xl"
              disabled={openPreview.isPending || advance.isPending}
              onClick={() => openPreview.mutate()}
            >
              {advance.isPending ? (
                <Loader2 className="mr-2 size-6 animate-spin" aria-hidden />
              ) : (
                <ChevronsRight className="mr-2 size-6" aria-hidden />
              )}
              {advance.isPending ? "Advancing…" : "Advance Turn"}
            </Button>
            <Button
              variant="outline"
              className="h-14 w-full text-lg"
              onClick={() => setConfirmFinal(true)}
            >
              <Flag className="mr-2 size-5" aria-hidden /> Call final turn
            </Button>
          </>
        )}
        <Button
          variant="outline"
          className="h-14 w-full text-lg"
          disabled={undo.isPending || advance.isPending || currentTurn === 0 || concluded}
          onClick={() => undo.mutate()}
        >
          <Undo2 className="mr-2 size-5" aria-hidden /> Undo last turn
        </Button>
      </div>

      <Dialog open={confirmFinal} onOpenChange={setConfirmFinal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">Call turn {currentTurn} the final turn?</DialogTitle>
            <DialogDescription className="text-base">
              Both sides play this turn in full. Advance Turn is then replaced by Declare Outcome.
              You can cancel this again at any point before you declare.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-3">
            <Button variant="outline" className="h-13 text-lg" onClick={() => setConfirmFinal(false)}>
              Cancel
            </Button>
            <Button
              className="h-13 text-lg"
              disabled={callFinal.isPending}
              onClick={() => callFinal.mutate()}
            >
              {callFinal.isPending && <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />}
              Call final turn
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">Advance to turn {preview?.next_turn}</DialogTitle>
            <DialogDescription className="text-base">
              Nothing changes until you confirm.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 text-lg">
            <PreviewList label="Effects activating" items={preview?.activating ?? []} />
            <PreviewList label="Effects expiring" items={preview?.expiring ?? []} />
            <PreviewList label="Dispatches sending" items={preview?.posts ?? []} />
            <div>
              <p className="text-gothic text-sm text-accent">Points released</p>
              <p className="mt-1 text-foreground">
                {preview?.banked_points ?? 0} pts across {preview?.banked_rows ?? 0} banked{" "}
                {preview?.banked_rows === 1 ? "entry" : "entries"}
              </p>
            </div>
          </div>

          <DialogFooter className="gap-3">
            <Button
              variant="outline"
              className="h-13 text-lg"
              onClick={() => setPreview(null)}
            >
              Cancel
            </Button>
            <Button
              className="h-13 text-lg"
              disabled={advance.isPending}
              onClick={() => advance.mutate()}
            >
              {advance.isPending && (
                <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />
              )}
              {advance.isPending ? "Advancing…" : `Confirm turn ${preview?.next_turn}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CollapsiblePanel>
  );
}

function PreviewList({ label, items }: { label: string; items: { id: string; title: string }[] }) {
  return (
    <div>
      <p className="text-gothic text-sm text-accent">
        {label} ({items.length})
      </p>
      {items.length === 0 ? (
        <p className="mt-1 text-muted-foreground">None</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {items.map((item) => (
            <li key={item.id} className="text-foreground">
              {item.title}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
