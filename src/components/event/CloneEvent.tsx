import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { CopyPlus, Loader2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const parts = [
  { key: "factions", label: "Factions" },
  { key: "systems", label: "Game systems" },
  { key: "definitions", label: "Effect library" },
  { key: "senders", label: "Senders" },
  { key: "media", label: "Media" },
  { key: "players", label: "Players (new login codes, no portraits)" },
  { key: "objectives", label: "Objectives (incl. secret missions of copied players)" },
  { key: "posts", label: "Dispatches (scheduled ones queued, with lead images)" },
  { key: "trackers", label: "Trackers (items keep their current state)" },
  { key: "rules", label: "House rules" },
  { key: "victory", label: "Victory conditions" },
] as const;

type PartKey = (typeof parts)[number]["key"];

export function CloneEvent({
  events,
}: {
  events: { id: string; name: string }[] | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [name, setName] = useState("");
  const [opts, setOpts] = useState<Record<PartKey, boolean>>(
    () => Object.fromEntries(parts.map((part) => [part.key, true])) as Record<PartKey, boolean>,
  );

  const source = events?.find((event) => event.id === sourceId);

  const preview = useQuery({
    queryKey: ["clone-preview", sourceId],
    enabled: Boolean(sourceId),
    queryFn: async () => {
      const counts = await Promise.all(
        (
          [
            ["factions", "factions"],
            ["game_systems", "systems"],
            ["effect_definitions", "definitions"],
            ["senders", "senders"],
            ["media", "media"],
          ] as const
        ).map(async ([table, key]) => {
          const { count } = await supabase
            .from(table)
            .select("id", { count: "exact", head: true })
            .eq("event_id", sourceId);
          return [key, count ?? 0] as const;
        }),
      );
      return Object.fromEntries(counts) as Record<string, number>;
    },
  });

  const clone = useMutation({
    mutationFn: async () => {
      if (!sourceId) throw new Error("Choose an event to copy from.");
      if (!name.trim()) throw new Error("Name the new event.");
      const { data, error } = await supabase.rpc("clone_event", {
        _source_id: sourceId,
        _name: name.trim(),
        _opts: opts,
      });
      if (error) throw error;
      const newId = data as unknown as string;

      const tally = await Promise.all(
        (
          [
            ["factions", "factions"],
            ["game_systems", "game systems"],
            ["effect_definitions", "effect definitions"],
            ["senders", "senders"],
            ["players", "players"],
            ["objectives", "objectives"],
            ["posts", "dispatches"],
          ] as const
        ).map(async ([table, label]) => {
          const { count } = await supabase
            .from(table)
            .select("id", { count: "exact", head: true })
            .eq("event_id", newId);
          return { label, count: count ?? 0 };
        }),
      );
      return { newId, tally };
    },
    onSuccess: ({ newId, tally }) => {
      const summary = tally
        .filter((row) => row.count > 0)
        .map((row) => `${row.count} ${row.label}`)
        .join(", ");
      toast.success(summary ? `Copied ${summary}.` : "New event created.");
      queryClient.invalidateQueries({ queryKey: ["events"] });
      setName("");
      setOpen(false);
      navigate({ to: "/events/$eventId", params: { eventId: newId }, search: { tab: "factions" } });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!open) {
    return (
      <Button
        variant="outline"
        size="lg"
        className="mt-4 h-13 w-full text-lg sm:w-auto"
        onClick={() => setOpen(true)}
      >
        <CopyPlus className="mr-2 size-5" aria-hidden /> Clone from existing event
      </Button>
    );
  }

  return (
    <form
      className="mt-6 space-y-5 border-t border-border pt-6"
      onSubmit={(e) => {
        e.preventDefault();
        clone.mutate();
      }}
    >
      <h3 className="text-xl text-foreground">Clone from existing event</h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Copy from</Label>
          <Select
            value={sourceId}
            onValueChange={(value) => {
              setSourceId(value);
              const chosen = events?.find((event) => event.id === value);
              if (chosen && !name.trim()) setName(`${chosen.name} (copy)`);
            }}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Source event">
              <SelectValue placeholder="Choose an event" />
            </SelectTrigger>
            <SelectContent>
              {events?.map((event) => (
                <SelectItem key={event.id} value={event.id} className="text-lg">
                  {event.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="clone-name" className="text-base">
            New event name
          </Label>
          <Input
            id="clone-name"
            className="h-13 text-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Siege of Vraks II"
          />
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-base text-muted-foreground">What to copy</legend>
        {parts.map((part) => (
          <label key={part.key} className="flex items-center gap-3 py-1 text-lg text-foreground">
            <Checkbox
              className="size-6"
              checked={opts[part.key]}
              onCheckedChange={(checked) =>
                setOpts((current) => ({ ...current, [part.key]: checked === true }))
              }
            />
            <span>
              {part.label}
              {preview.data?.[part.key] !== undefined && (
                <span className="text-muted-foreground"> · {preview.data[part.key]}</span>
              )}
            </span>
          </label>
        ))}
      </fieldset>

      <p className="text-base text-muted-foreground">
        Copied players get fresh login codes — print new code slips. Portraits,
        matches, results, live effects and scores are never copied. Turn-scheduled dispatches arrive queued and fire on their turn;
        hand-fired ones are held as drafts.
        {source ? ` The new event starts at turn 0.` : ""}
      </p>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" className="h-14 flex-1 text-lg" disabled={clone.isPending}>
          {clone.isPending && <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />}
          {clone.isPending ? "Cloning…" : "Create clone"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-14 text-lg"
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
