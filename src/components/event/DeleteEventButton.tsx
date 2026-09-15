import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteEvent } from "@/lib/events.functions";

export function DeleteEventButton({ eventId, eventName }: { eventId: string; eventName: string }) {
  const queryClient = useQueryClient();
  const removeEvent = useServerFn(deleteEvent);
  const [open, setOpen] = useState(false);

  const remove = useMutation({
    mutationFn: () => removeEvent({ data: { eventId } }),
    onSuccess: async ({ eventName: deletedName }) => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: ["event", eventId] });
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      toast.success(`${deletedName} deleted.`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-12 shrink-0 text-destructive hover:text-destructive"
          aria-label={`Delete ${eventName}`}
          title="Delete event"
        >
          <Trash2 className="size-5" aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {eventName}?</AlertDialogTitle>
          <AlertDialogDescription className="text-base leading-relaxed">
            This permanently deletes the event, including its players, matches, dispatches, scores,
            objectives, and effects. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Keep event</AlertDialogCancel>
          <AlertDialogAction
            disabled={remove.isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={(event) => {
              event.preventDefault();
              remove.mutate();
            }}
          >
            {remove.isPending ? (
              <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="mr-2 size-4" aria-hidden />
            )}
            {remove.isPending ? "Deleting…" : "Delete permanently"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}