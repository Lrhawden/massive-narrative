import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { capsColumns, useCapUsage, type CapUsageRow, type EventCaps } from "./caps";
import { CollapsiblePanel } from "./CollapsiblePanel";

type CapField = {
  key: keyof EventCaps;
  toggle: keyof EventCaps;
  label: string;
  help: string;
  suffix?: string;
};

const fields: CapField[] = [
  {
    key: "player_cap",
    toggle: "player_cap_enabled",
    label: "Points per player, whole event",
    help: "Nobody can bank more than this across the campaign.",
  },
  {
    key: "player_turn_cap",
    toggle: "player_turn_cap_enabled",
    label: "Points per player, per turn",
    help: "Caps how much one player can earn in a single turn.",
  },
  {
    key: "player_share_cap",
    toggle: "player_share_cap_enabled",
    label: "Share of their faction's score",
    help: "Stops one player carrying the whole faction.",
    suffix: "%",
  },
  {
    key: "faction_cap",
    toggle: "faction_cap_enabled",
    label: "Points per faction",
    help: "A ceiling on the faction's total.",
  },
];

export function ScoringCapsPanel({
  eventId,
  currentTurn,
}: {
  eventId: string;
  currentTurn: number;
}) {
  const queryClient = useQueryClient();
  const usage = useCapUsage(eventId);
  const [draft, setDraft] = useState<EventCaps | null>(null);

  const caps = useQuery({
    queryKey: ["scoring-caps", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select(capsColumns)
        .eq("id", eventId)
        .single();
      if (error) throw error;
      return data as unknown as EventCaps;
    },
  });

  useEffect(() => {
    if (caps.data && !draft) setDraft({ ...caps.data });
  }, [caps.data, draft]);

  const save = useMutation({
    mutationFn: async (next: EventCaps) => {
      const { error } = await supabase.from("events").update(next as any).eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Caps updated. They apply to points awarded from now on.");
      queryClient.invalidateQueries({ queryKey: ["scoring-caps", eventId] });
      queryClient.invalidateQueries({ queryKey: ["cap-usage", eventId] });
      queryClient.invalidateQueries({ queryKey: ["headroom", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rows = usage.data?.rows ?? [];
  const capped = rows.filter((row) => row.cap !== null && row.total >= (row.cap ?? 0));
  const showEarlyWarning = capped.length > 0 && currentTurn <= 3;

  return (
    <CollapsiblePanel title="Scoring caps" id="scoring-caps">
      <p className="text-base text-muted-foreground">
        Caps refuse the excess outright. If there is only part of a cap left, that part is still
        awarded. Changes never take points away that are already banked.
      </p>

      {showEarlyWarning && (
        <div className="mt-4 flex items-start gap-3 rounded-lg border border-accent/60 bg-accent/10 p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
          <p className="text-base text-foreground">
            {capped.length} player{capped.length === 1 ? "" : "s"} capped out early — consider
            raising the cap.
          </p>
        </div>
      )}

      {draft && (
        <div className="mt-5 space-y-5">
          {fields.map((field) => {
            const enabled = Boolean(draft[field.toggle]);
            const value = draft[field.key];
            return (
              <div key={String(field.key)} className="space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <Label className="text-base" htmlFor={`cap-${String(field.key)}`}>
                    {field.label}
                  </Label>
                  <Switch
                    checked={enabled}
                    aria-label={`Use ${field.label}`}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, [field.toggle]: checked } as EventCaps)
                    }
                  />
                </div>
                <p className="text-base text-muted-foreground">{field.help}</p>
                <div className="flex items-center gap-2">
                  <Input
                    id={`cap-${String(field.key)}`}
                    className="h-13 w-32 text-lg"
                    inputMode="decimal"
                    disabled={!enabled}
                    value={value === null || value === undefined ? "" : String(value)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        [field.key]: e.target.value === "" ? null : Number(e.target.value),
                      } as EventCaps)
                    }
                  />
                  {field.suffix && (
                    <span className="text-lg text-muted-foreground">{field.suffix}</span>
                  )}
                </div>
              </div>
            );
          })}

          <div className="flex gap-3">
            <Button
              className="h-13 flex-1 text-lg"
              disabled={save.isPending}
              onClick={() => save.mutate(draft)}
            >
              Save caps
            </Button>
            <Button
              variant="outline"
              className="h-13 text-lg"
              onClick={() => setDraft(caps.data ? { ...caps.data } : null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <h3 className="mt-8 text-lg text-foreground">Cap usage</h3>
      <ul className="mt-3 space-y-3">
        {rows.length === 0 && <li className="text-base text-muted-foreground">No players yet.</li>}
        {rows.map((row) => (
          <CapUsageItem key={row.id} row={row} eventId={eventId} />
        ))}
      </ul>
    </CollapsiblePanel>
  );
}

function CapUsageItem({
  row,
  eventId,
}: {
  row: CapUsageRow;
  eventId: string;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [override, setOverride] = useState(
    row.cap_override === null ? "" : String(row.cap_override),
  );

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("players")
        .update({ cap_override: override.trim() === "" ? null : Number(override) })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Personal cap saved.");
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ["cap-usage", eventId] });
      queryClient.invalidateQueries({ queryKey: ["headroom", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pct = row.cap && row.cap > 0 ? Math.min(100, (row.total / row.cap) * 100) : 0;
  const atCap = row.cap !== null && row.total >= row.cap;
  const near = !atCap && row.cap !== null && pct >= 80;
  const barColour = atCap
    ? "var(--color-destructive)"
    : near
      ? "oklch(0.78 0.14 78)"
      : "var(--color-accent)";

  return (
    <li className="rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-lg text-foreground">{row.display_name}</span>
        <span className="text-base text-muted-foreground">
          <span className="text-gothic text-lg text-accent">{row.total}</span>
          {row.cap !== null ? ` of ${row.cap}` : " points"}
          {row.sharePct !== null ? ` · ${row.sharePct}% of faction` : ""}
          {row.refused > 0 ? ` · ${row.refused} refused` : ""}
        </span>
      </div>
      {row.cap !== null && (
        <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.round(pct)}%`, backgroundColor: barColour }}
          />
        </div>
      )}
      {atCap && <p className="mt-2 text-base text-destructive">At cap</p>}

      {editing ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`override-${row.id}`}>
              Personal cap (blank = event cap)
            </Label>
            <Input
              id={`override-${row.id}`}
              className="h-13 w-32 text-lg"
              inputMode="numeric"
              value={override}
              onChange={(e) => setOverride(e.target.value)}
            />
          </div>
          <Button className="h-13 text-lg" disabled={save.isPending} onClick={() => save.mutate()}>
            Save
          </Button>
          <Button variant="outline" className="h-13 text-lg" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          variant="ghost"
          className="mt-2 h-11 px-3 text-base"
          onClick={() => setEditing(true)}
        >
          {row.cap_override === null ? "Set a personal cap" : "Edit personal cap"}
        </Button>
      )}
    </li>
  );
}
