import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useEventFactions } from "./hooks";
import {
  starterStates,
  statesOf,
  stateInfo,
  nextStateKey,
  trackerKinds,
  trackerKindLabels,
  trackerScopes,
  trackerVisibilities,
  trackerVisibilityLabels,
  useStaffTrackers,
  type StaffTracker,
  type TrackerState,
} from "./trackers";

export function TrackersTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const trackers = useStaffTrackers(eventId);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"counter" | "item_set">("counter");
  const [scope, setScope] = useState<"faction" | "global">("faction");

  const create = useMutation({
    mutationFn: async () => {
      const clean = name.trim();
      if (!clean) throw new Error("Give the tracker a name.");
      const { error } = await supabase.from("trackers").insert({
        event_id: eventId,
        name: clean,
        kind,
        scope: kind === "item_set" ? "faction" : scope,
        states: kind === "item_set" ? (starterStates as never) : null,
        sort_order: trackers.data?.length ?? 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      toast.success("Tracker added.");
      queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <section className="panel p-5">
        <h2 className="text-xl text-foreground">Add a tracker</h2>
        <p className="mt-1 text-base text-muted-foreground">
          A counter tallies up (gates opened, hulls evacuated). A set of things holds named
          items you move between states (objectives held, cities taken).
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="tracker-name" className="text-base">
              Name
            </Label>
            <Input
              id="tracker-name"
              className="h-13 text-lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Chaos Gates"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-base">Kind</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger className="h-13 text-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trackerKinds.map((option) => (
                  <SelectItem key={option} value={option} className="text-lg">
                    {trackerKindLabels[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {kind === "counter" && (
          <div className="mt-3 max-w-xs space-y-2">
            <Label className="text-base">Counted per</Label>
            <Select value={scope} onValueChange={(v) => setScope(v as typeof scope)}>
              <SelectTrigger className="h-13 text-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="faction" className="text-lg">
                  Each faction
                </SelectItem>
                <SelectItem value="global" className="text-lg">
                  The whole campaign
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <Button
          className="mt-4 h-13 w-full text-lg sm:w-auto"
          disabled={create.isPending}
          onClick={() => create.mutate()}
        >
          <Plus className="mr-2 size-5" aria-hidden /> Add tracker
        </Button>
      </section>

      {trackers.data?.length === 0 && (
        <p className="text-lg text-muted-foreground">
          No trackers yet. Everything else works exactly as before until you add one.
        </p>
      )}

      {trackers.data?.map((tracker) => (
        <TrackerCard key={tracker.id} eventId={eventId} tracker={tracker} />
      ))}
    </div>
  );
}

const slugState = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

type StateRow = TrackerState & { orig: string | null; keyTouched: boolean };

function OrphanBanner({ tracker, onDone }: { tracker: StaffTracker; onDone: () => void }) {
  const saved = statesOf(tracker);
  const known = new Set(saved.map((s) => s.key));
  const orphans = tracker.itemRows.filter((item) => !known.has(item.state));
  const keys = [...new Set(orphans.map((item) => item.state))];
  const remap = useMutation({
    mutationFn: async (to: string) => {
      const { data, error } = await supabase.rpc("remap_tracker_items", {
        _tracker_id: tracker.id,
        _from: keys,
        _to: to,
      });
      if (error) throw error;
      return (data as number) ?? 0;
    },
    onSuccess: (n) => {
      toast.success(`Moved ${n} items.`);
      onDone();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (orphans.length === 0) return null;
  return (
    <div
      role="alert"
      className="mt-4 rounded-lg border border-destructive bg-destructive/10 p-4 text-base text-destructive"
    >
      <p>
        {orphans.length} items are in a state this tracker no longer has:{" "}
        {keys.map((k) => `'${k}'`).join(", ")}.
      </p>
      {saved.length > 0 && (
        <div className="mt-3 max-w-xs">
          <Select disabled={remap.isPending} onValueChange={(to) => remap.mutate(to)}>
            <SelectTrigger className="h-12 text-base" aria-label="Move these items to">
              <SelectValue placeholder="Move them all to…" />
            </SelectTrigger>
            <SelectContent>
              {saved.map((s) => (
                <SelectItem key={s.key} value={s.key} className="text-base">
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

function TrackerCard({ eventId, tracker }: { eventId: string; tracker: StaffTracker }) {
  const queryClient = useQueryClient();
  const factions = useEventFactions(eventId);
  const [panel, setPanel] = useState<null | "settings" | "items" | "log">(null);
  const [reason, setReason] = useState("");
  const states = statesOf(tracker);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });
    queryClient.invalidateQueries({ queryKey: ["tracker-log", tracker.id] });
    queryClient.invalidateQueries({ queryKey: ["scores", eventId] });
  };

  const bump = useMutation({
    mutationFn: async ({ factionId, delta }: { factionId: string | null; delta: number }) => {
      const why = reason.trim();
      const { error } = await supabase.rpc("adjust_tracker_value", {
        _tracker_id: tracker.id,
        _faction_id: factionId as string,
        _delta: delta,
        ...(why ? { _reason: why } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setReason("");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setItemState = useMutation({
    mutationFn: async ({
      itemId,
      state,
      heldBy,
    }: {
      itemId: string;
      state: string;
      heldBy?: string | null;
    }) => {
      const why = reason.trim();
      const { error } = await supabase.rpc("set_tracker_item_state", {
        _item_id: itemId,
        _state: state,
        ...(heldBy ? { _held_by: heldBy } : {}),
        ...(why ? { _reason: why } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setReason("");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const revealAll = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("reveal_tracker_items", {
        _tracker_id: tracker.id,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count) => {
      toast.success(count > 0 ? `Revealed ${count}.` : "Nothing was hidden.");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const resetAll = useMutation({
    mutationFn: async (state: string) => {
      const { data, error } = await supabase.rpc("reset_tracker_items", {
        _tracker_id: tracker.id,
        _state: state,
      });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count) => {
      toast.success(`Reset ${count}.`);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const counterRows =
    tracker.scope === "global"
      ? [{ id: null as string | null, name: "Campaign", colour: "#C89B4A" }]
      : (factions.data ?? []).map((faction) => ({
          id: faction.id as string | null,
          name: faction.name,
          colour: faction.colour,
        }));

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="text-xl text-foreground">{tracker.name}</h3>
          <p className="text-gothic text-sm text-accent">
            {trackerKindLabels[tracker.kind]} · {trackerVisibilityLabels[tracker.visibility]}
            {tracker.points_per_unit != null && ` · ${tracker.points_per_unit} pts each`}
            {!tracker.enabled && " · off"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11 text-base"
            onClick={() => setPanel(panel === "settings" ? null : "settings")}
          >
            Settings
          </Button>
          {tracker.kind === "item_set" && (
            <Button
              variant="outline"
              className="h-11 text-base"
              onClick={() => setPanel(panel === "items" ? null : "items")}
            >
              States & items
            </Button>
          )}
          <Button
            variant="ghost"
            className="h-11 text-base"
            onClick={() => setPanel(panel === "log" ? null : "log")}
          >
            History
          </Button>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <Label htmlFor={`reason-${tracker.id}`} className="text-base">
          Reason for the next change (optional)
        </Label>
        <Input
          id={`reason-${tracker.id}`}
          className="h-13 text-lg"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Breached at dusk"
        />
      </div>

      {tracker.kind === "counter" ? (
        <ul className="mt-4 space-y-3">
          {counterRows.map((row) => {
            const value =
              tracker.valueRows.find((entry) =>
                row.id === null ? entry.faction_id === null : entry.faction_id === row.id,
              )?.value ?? 0;
            return (
              <li key={row.id ?? "global"} className="flex items-center gap-3">
                <span
                  className="size-5 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: row.colour }}
                  aria-hidden
                />
                <span className="flex-1 text-lg text-foreground">{row.name}</span>
                <span className="text-gothic w-24 text-right text-xl text-accent">
                  {value}
                  {tracker.target != null && ` / ${tracker.target}`}
                </span>
                <Button
                  variant="outline"
                  className="size-13 shrink-0"
                  aria-label={`One fewer for ${row.name}`}
                  disabled={bump.isPending}
                  onClick={() => bump.mutate({ factionId: row.id, delta: -1 })}
                >
                  <Minus className="size-6" aria-hidden />
                </Button>
                <Button
                  className="size-13 shrink-0"
                  aria-label={`One more for ${row.name}`}
                  disabled={bump.isPending}
                  onClick={() => bump.mutate({ factionId: row.id, delta: 1 })}
                >
                  <Plus className="size-6" aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <OrphanBanner tracker={tracker} onDone={refresh} />
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {tracker.itemRows.map((item) => {
              const info = stateInfo(tracker, item.state);
              return (
                <li
                  key={item.id}
                  className="rounded-lg border border-l-4 border-border bg-card p-4"
                  style={{ borderLeftColor: info?.colour ?? "#4A4A4A" }}
                >
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => {
                      const next = nextStateKey(tracker, item.state);
                      if (next) setItemState.mutate({ itemId: item.id, state: next });
                    }}
                  >
                    <span className="text-lg text-foreground">{item.label}</span>
                    <span className="text-gothic mt-1 block text-sm text-muted-foreground">
                      {info?.label ?? item.state}
                      {item.hidden && " · hidden"}
                    </span>
                    {item.detail && (
                      <span className="mt-1 block text-base text-muted-foreground">
                        {item.detail}
                      </span>
                    )}
                  </button>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Select
                      value={item.state}
                      onValueChange={(state) => setItemState.mutate({ itemId: item.id, state })}
                    >
                      <SelectTrigger className="h-12 flex-1 text-base">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {states.map((state) => (
                          <SelectItem key={state.key} value={state.key} className="text-base">
                            {state.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={item.held_by ?? "none"}
                      onValueChange={(value) =>
                        setItemState.mutate({
                          itemId: item.id,
                          state: item.state,
                          heldBy: value === "none" ? null : value,
                        })
                      }
                    >
                      <SelectTrigger className="h-12 flex-1 text-base">
                        <SelectValue placeholder="Held by" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none" className="text-base">
                          Nobody
                        </SelectItem>
                        {(factions.data ?? []).map((faction) => (
                          <SelectItem key={faction.id} value={faction.id} className="text-base">
                            {faction.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="h-12 text-base"
              disabled={revealAll.isPending}
              onClick={() => revealAll.mutate()}
            >
              Reveal everything
            </Button>
            {statesOf(tracker)[0] && (
              <Button
                variant="outline"
                className="h-12 text-base"
                disabled={resetAll.isPending}
                onClick={() => resetAll.mutate(statesOf(tracker)[0]!.key)}
              >
                Reset all to {statesOf(tracker)[0]!.label}
              </Button>
            )}
          </div>
        </>
      )}

      {panel === "settings" && <TrackerSettings eventId={eventId} tracker={tracker} />}
      {panel === "items" && <ItemsEditor eventId={eventId} tracker={tracker} />}
      {panel === "log" && <TrackerHistory tracker={tracker} />}
    </section>
  );
}

function TrackerSettings({ eventId, tracker }: { eventId: string; tracker: StaffTracker }) {
  const queryClient = useQueryClient();
  const states = statesOf(tracker);
  const [form, setForm] = useState({
    name: tracker.name,
    target: tracker.target?.toString() ?? "",
    points_per_unit: tracker.points_per_unit?.toString() ?? "",
    points_state: tracker.points_state ?? "",
    visibility: tracker.visibility,
    scope: tracker.scope,
    show_on_display: tracker.show_on_display,
    show_to_players: tracker.show_to_players,
    enabled: tracker.enabled,
    sort_order: tracker.sort_order.toString(),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Give the tracker a name.");
      const { error } = await supabase
        .from("trackers")
        .update({
          name: form.name.trim(),
          target: form.target.trim() ? Number(form.target) : null,
          points_per_unit: form.points_per_unit.trim() ? Number(form.points_per_unit) : null,
          points_state: form.points_state || null,
          visibility: form.visibility,
          scope: form.scope,
          show_on_display: form.show_on_display,
          show_to_players: form.show_to_players,
          enabled: form.enabled,
          sort_order: Number(form.sort_order) || 0,
        })
        .eq("id", tracker.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tracker updated.");
      queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("trackers").delete().eq("id", tracker.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tracker removed.");
      queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="mt-5 space-y-4 rounded-lg border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Name</Label>
          <Input
            className="h-13 text-lg"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base">Target (blank for an open tally)</Label>
          <Input
            className="h-13 text-lg"
            inputMode="numeric"
            value={form.target}
            onChange={(e) => setForm({ ...form, target: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base">Points each (blank for no points)</Label>
          <Input
            className="h-13 text-lg"
            inputMode="numeric"
            value={form.points_per_unit}
            onChange={(e) => setForm({ ...form, points_per_unit: e.target.value })}
          />
        </div>
        {tracker.kind === "item_set" && (
          <div className="space-y-2">
            <Label className="text-base">Scoring state</Label>
            <Select
              value={form.points_state || "none"}
              onValueChange={(value) =>
                setForm({ ...form, points_state: value === "none" ? "" : value })
              }
            >
              <SelectTrigger className="h-13 text-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none" className="text-lg">
                  None
                </SelectItem>
                {states.map((state) => (
                  <SelectItem key={state.key} value={state.key} className="text-lg">
                    {state.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-2">
          <Label className="text-base">Who can see it</Label>
          <Select
            value={form.visibility}
            onValueChange={(value) => setForm({ ...form, visibility: value })}
          >
            <SelectTrigger className="h-13 text-lg">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {trackerVisibilities.map((option) => (
                <SelectItem key={option} value={option} className="text-lg">
                  {trackerVisibilityLabels[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {tracker.kind === "counter" && (
          <div className="space-y-2">
            <Label className="text-base">Counted per</Label>
            <Select
              value={form.scope}
              onValueChange={(value) => setForm({ ...form, scope: value })}
            >
              <SelectTrigger className="h-13 text-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trackerScopes.map((option) => (
                  <SelectItem key={option} value={option} className="text-lg">
                    {option === "faction" ? "Each faction" : "The whole campaign"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-2">
          <Label className="text-base">Order on screen</Label>
          <Input
            className="h-13 text-lg"
            inputMode="numeric"
            value={form.sort_order}
            onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
          />
        </div>
      </div>

      <div className="space-y-3">
        {(
          [
            ["show_on_display", "Show on the big screen"],
            ["show_to_players", "Show in the player app"],
            ["enabled", "Tracker is in play"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-lg text-foreground">
            <Checkbox
              className="size-6"
              checked={form[key]}
              onCheckedChange={(checked) => setForm({ ...form, [key]: checked === true })}
            />
            {label}
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button className="h-13 flex-1 text-lg" disabled={save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
        <Button
          variant="outline"
          className="h-13 text-lg text-destructive"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          <Trash2 className="mr-2 size-5" aria-hidden /> Delete
        </Button>
      </div>
    </div>
  );
}

function ItemsEditor({ eventId, tracker }: { eventId: string; tracker: StaffTracker }) {
  const queryClient = useQueryClient();
  // Each row remembers the key it was loaded with, so a rename yields old -> new.
  const [states, setStates] = useState<StateRow[]>(() => {
    const current = statesOf(tracker);
    return current.length > 0
      ? current.map((s) => ({ ...s, orig: s.key, keyTouched: true }))
      : starterStates.map((s) => ({ ...s, orig: null, keyTouched: true }));
  });
  const [bulk, setBulk] = useState("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["trackers", eventId] });

  const saveStates = useMutation({
    mutationFn: async () => {
      const rows = states
        .map((state) => ({
          key: slugState(state.key),
          label: state.label.trim() || state.key.trim(),
          colour: state.colour,
          orig: state.orig,
        }))
        .filter((state) => state.key);
      if (rows.length === 0) throw new Error("Keep at least one state.");
      const seen = new Set<string>();
      for (const row of rows) {
        if (seen.has(row.key)) throw new Error(`Two states use the key '${row.key}'.`);
        seen.add(row.key);
      }
      const renames: Record<string, string> = {};
      for (const row of rows) if (row.orig && row.orig !== row.key) renames[row.orig] = row.key;
      const surviving = new Set([...rows.map((r) => r.key), ...Object.keys(renames)]);
      const counts = new Map<string, number>();
      for (const item of tracker.itemRows) {
        if (!surviving.has(item.state)) counts.set(item.state, (counts.get(item.state) ?? 0) + 1);
      }
      const [orphan] = [...counts.entries()];
      if (orphan) {
        throw new Error(
          `${orphan[1]} items are in '${orphan[0]}'. Move them first or rename this state instead.`,
        );
      }
      const { data, error } = await supabase.rpc("save_tracker_states", {
        _tracker_id: tracker.id,
        _states: rows.map(({ key, label, colour }) => ({ key, label, colour })) as never,
        _renames: renames as never,
      });
      if (error) throw error;
      return (data as { moved?: number } | null)?.moved ?? 0;
    },
    onSuccess: (moved) => {
      toast.success(moved > 0 ? `States saved. Moved ${moved} items.` : "States saved.");
      setStates((rows) =>
        rows
          .map((r) => ({ ...r, key: slugState(r.key), keyTouched: true }))
          .filter((r) => r.key)
          .map((r) => ({ ...r, orig: r.key })),
      );
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addItems = useMutation({
    mutationFn: async () => {
      const lines = bulk
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      if (lines.length === 0) throw new Error("Paste one thing per line.");
      const first = statesOf(tracker)[0]?.key ?? states[0]?.key;
      if (!first) throw new Error("Save the states first.");
      const base = tracker.itemRows.length;
      const { error } = await supabase.from("tracker_items").insert(
        lines.map((line, index) => {
          const [label, detail] = line.split("|").map((part) => part.trim());
          return {
            tracker_id: tracker.id,
            label: label!,
            detail: detail || null,
            state: first,
            sort_order: base + index,
          };
        }),
      );
      if (error) throw error;
      return lines.length;
    },
    onSuccess: (count) => {
      setBulk("");
      toast.success(`Added ${count}.`);
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const editItem = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: { label?: string; detail?: string | null; hidden?: boolean };
    }) => {
      const { error } = await supabase.from("tracker_items").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error: Error) => toast.error(error.message),
  });

  const removeItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tracker_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="mt-5 space-y-6 rounded-lg border border-border p-4">
      <div>
        <h4 className="text-lg text-foreground">States</h4>
        <p className="mt-1 text-base text-muted-foreground">
          The first state is what new and reset items start in.
        </p>
        <ul className="mt-3 space-y-3">
          {states.map((state, index) => (
            <li key={index} className="flex flex-wrap items-end gap-2">
              <div className="min-w-32 flex-1 space-y-1">
                <Label className="text-sm">Label</Label>
                <Input
                  className="h-12 text-base"
                  value={state.label}
                  onChange={(e) =>
                    setStates(
                      states.map((row, i) =>
                        i === index
                          ? {
                              ...row,
                              label: e.target.value,
                              key: row.keyTouched ? row.key : slugState(e.target.value),
                            }
                          : row,
                      ),
                    )
                  }
                />
              </div>
              <div className="w-36 space-y-1">
                <Label className="text-sm text-muted-foreground">Key</Label>
                <Input
                  className="h-12 font-mono text-sm text-muted-foreground"
                  value={state.key}
                  aria-describedby={`state-key-help-${index}`}
                  onChange={(e) =>
                    setStates(
                      states.map((row, i) =>
                        i === index ? { ...row, key: e.target.value, keyTouched: true } : row,
                      ),
                    )
                  }
                />
                <p id={`state-key-help-${index}`} className="text-xs text-muted-foreground">
                  used in rules and victory checks — lowercase
                </p>
              </div>
              <div className="space-y-1">
                <Label className="text-sm">Colour</Label>
                <input
                  type="color"
                  className="h-12 w-16 rounded border border-border bg-card"
                  value={state.colour}
                  onChange={(e) =>
                    setStates(
                      states.map((row, i) =>
                        i === index ? { ...row, colour: e.target.value } : row,
                      ),
                    )
                  }
                />
              </div>
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => setStates(states.filter((_, i) => i !== index))}
              >
                Remove
              </Button>
              <Button
                variant="ghost"
                className="h-12 text-base"
                disabled={index === 0}
                onClick={() => {
                  const next = [...states];
                  const [moved] = next.splice(index, 1);
                  next.splice(index - 1, 0, moved!);
                  setStates(next);
                }}
              >
                Up
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button
            variant="outline"
            className="h-12 text-base"
            onClick={() =>
              setStates([...states, { key: "", label: "", colour: "#4A4A4A", orig: null, keyTouched: false }])
            }
          >
            Add state
          </Button>
          <Button
            className="h-12 text-base"
            disabled={saveStates.isPending}
            onClick={() => saveStates.mutate()}
          >
            Save states
          </Button>
        </div>
      </div>

      <div>
        <h4 className="text-lg text-foreground">Add things</h4>
        <p className="mt-1 text-base text-muted-foreground">
          One per line. Add a detail after a vertical bar: The First Gate | tier one, north spur
        </p>
        <Textarea
          className="mt-3 min-h-32 text-lg"
          value={bulk}
          onChange={(e) => setBulk(e.target.value)}
          placeholder={"The First Gate\nThe Second Gate | tier two"}
        />
        <Button
          className="mt-3 h-13 w-full text-lg sm:w-auto"
          disabled={addItems.isPending}
          onClick={() => addItems.mutate()}
        >
          Add to the board
        </Button>
      </div>

      {tracker.itemRows.length > 0 && (
        <ul className="space-y-3">
          {tracker.itemRows.map((item) => (
            <li key={item.id} className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
              <div className="min-w-40 flex-1 space-y-1">
                <Label className="text-sm">Label</Label>
                <Input
                  className="h-12 text-base"
                  defaultValue={item.label}
                  onBlur={(e) =>
                    e.target.value.trim() &&
                    e.target.value !== item.label &&
                    editItem.mutate({ id: item.id, patch: { label: e.target.value.trim() } })
                  }
                />
              </div>
              <div className="min-w-40 flex-1 space-y-1">
                <Label className="text-sm">Detail</Label>
                <Input
                  className="h-12 text-base"
                  defaultValue={item.detail ?? ""}
                  onBlur={(e) =>
                    e.target.value !== (item.detail ?? "") &&
                    editItem.mutate({
                      id: item.id,
                      patch: { detail: e.target.value.trim() || null },
                    })
                  }
                />
              </div>
              <label className="flex h-12 items-center gap-2 text-base text-foreground">
                <Checkbox
                  className="size-6"
                  checked={item.hidden}
                  onCheckedChange={(checked) =>
                    editItem.mutate({ id: item.id, patch: { hidden: checked === true } })
                  }
                />
                Hidden
              </label>
              <Button
                variant="outline"
                className="h-12 text-base text-destructive"
                onClick={() => removeItem.mutate(item.id)}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TrackerHistory({ tracker }: { tracker: StaffTracker }) {
  const log = useQuery({
    queryKey: ["tracker-log", tracker.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tracker_log")
        .select("id, turn, from_value, to_value, reason, created_at, item_id, faction_id")
        .eq("tracker_id", tracker.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });

  return (
    <ul className="mt-5 space-y-2 rounded-lg border border-border p-4 text-base text-muted-foreground">
      {log.data?.length === 0 && <li>Nothing has changed yet.</li>}
      {log.data?.map((row) => (
        <li key={row.id}>
          Turn {row.turn}: {row.from_value ?? "—"} → {row.to_value ?? "—"}
          {row.reason && ` · ${row.reason}`}
        </li>
      ))}
    </ul>
  );
}
