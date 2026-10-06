import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useEventFactions } from "./hooks";
import { AutoCheckNote } from "./AutoCheckNote";
import { statesOf, useStaffTrackers } from "./trackers";
import {
  autoCheckProblems,
  tierNames,
  useDraftPosts,
  useVictoryConditions,
  type AutoCheck,
  type AutoCheckOp,
  type TrackerMeta,
  type VictoryCondition,
  type VictoryTier,
} from "./victory";

type AutoCheckKind = "none" | "tracker_state_count" | "points_lead";

type Draft = {
  name: string;
  tier: VictoryTier;
  winner: string;
  flavour: string;
  checkFrom: string;
  delay: string;
  enabled: boolean;
  postIds: string[];
  autoKind: AutoCheckKind;
  autoTracker: string;
  autoStates: string[];
  autoOp: AutoCheckOp;
  autoCount: string;
  autoFaction: string;
  autoStale: boolean;
};

const autoOps: AutoCheckOp[] = ["=", ">=", "<=", ">", "<"];

const opLabels: Record<AutoCheckOp, string> = {
  "=": "exactly",
  ">=": "at least",
  "<=": "at most",
  ">": "more than",
  "<": "fewer than",
};

const blank: Draft = {
  name: "",
  tier: "major",
  winner: "none",
  flavour: "",
  checkFrom: "",
  delay: "20",
  enabled: true,
  postIds: [],
  autoKind: "none",
  autoTracker: "",
  autoStates: [],
  autoOp: ">=",
  autoCount: "1",
  autoFaction: "",
  autoStale: false,
};

function toDraft(row: VictoryCondition): Draft {
  const check = row.auto_check as AutoCheck | null;
  let auto: Partial<Draft> = {};
  if (check && typeof check === "object") {
    if (
      check.type === "tracker_state_count" &&
      typeof check.tracker === "string" &&
      Array.isArray(check.states)
    ) {
      auto = {
        autoKind: "tracker_state_count",
        autoTracker: check.tracker,
        autoStates: check.states.filter((key): key is string => typeof key === "string"),
        autoOp: autoOps.includes(check.op as AutoCheckOp) ? (check.op as AutoCheckOp) : ">=",
        autoCount: String(check.count ?? 1),
      };
    } else if (check.type === "points_lead" && typeof check.faction === "string") {
      auto = { autoKind: "points_lead", autoFaction: check.faction };
    } else {
      auto = { autoStale: true };
    }
  }
  return {
    name: row.name,
    tier: row.tier,
    winner: row.winner_faction_id ?? "none",
    flavour: row.flavour ?? "",
    checkFrom: row.check_from_turn === null ? "" : String(row.check_from_turn),
    delay: String(row.post_delay_seconds ?? 20),
    enabled: row.enabled,
    postIds: row.post_ids ?? [],
    autoKind: "none",
    autoTracker: "",
    autoStates: [],
    autoOp: ">=",
    autoCount: "1",
    autoFaction: "",
    autoStale: false,
    ...auto,
  };
}

export function VictoryTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const conditions = useVictoryConditions(eventId);
  const factions = useEventFactions(eventId);
  const posts = useDraftPosts(eventId);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [adding, setAdding] = useState(false);

  const draftPosts = (posts.data ?? []).filter((post: any) => post.status === "draft");
  const trackers = useStaffTrackers(eventId);
  const trackerMetas: TrackerMeta[] = (trackers.data ?? []).map((tracker) => ({
    name: tracker.name,
    stateKeys: statesOf(tracker).map((state) => state.key),
    itemCount: tracker.itemRows.length,
  }));
  const autoTrackerRow = (trackers.data ?? []).find((t) => t.name === draft.autoTracker);
  const autoTrackerStates = autoTrackerRow ? statesOf(autoTrackerRow) : [];

  function draftAutoCheck(): AutoCheck | null {
    if (draft.autoKind === "tracker_state_count" && draft.autoTracker) {
      return {
        type: "tracker_state_count",
        tracker: draft.autoTracker,
        states: draft.autoStates,
        op: draft.autoOp,
        count: Number(draft.autoCount) || 0,
      };
    }
    if (draft.autoKind === "points_lead" && draft.autoFaction) {
      return { type: "points_lead", faction: draft.autoFaction };
    }
    return null;
  }

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["victory", eventId] });
  }

  function payload(sortOrder: number) {
    if (!draft.name.trim()) throw new Error("Give the condition a name.");
    let autoCheck: unknown = null;
    if (draft.autoKind === "tracker_state_count") {
      if (!draft.autoTracker) throw new Error("Pick a tracker for the auto-check.");
      if (draft.autoStates.length === 0)
        throw new Error("Pick at least one state for the auto-check.");
      const count = Number(draft.autoCount);
      if (!Number.isFinite(count)) throw new Error("Give the auto-check a number of items.");
      autoCheck = {
        type: "tracker_state_count",
        tracker: draft.autoTracker,
        states: draft.autoStates,
        op: draft.autoOp,
        count,
      };
    } else if (draft.autoKind === "points_lead") {
      if (!draft.autoFaction) throw new Error("Pick a faction for the auto-check.");
      autoCheck = { type: "points_lead", faction: draft.autoFaction };
    }
    return {
      event_id: eventId,
      name: draft.name.trim(),
      tier: draft.tier,
      winner_faction_id: draft.winner === "none" ? null : draft.winner,
      flavour: draft.flavour.trim() || null,
      check_from_turn: draft.checkFrom.trim() ? Number(draft.checkFrom) : null,
      post_ids: draft.postIds,
      post_delay_seconds: Number(draft.delay) || 0,
      auto_check: autoCheck,
      sort_order: sortOrder,
      enabled: draft.enabled,
    };
  }

  const create = useMutation({
    mutationFn: async () => {
      const next = (conditions.data?.length ?? 0) * 10;
      const { error } = await supabase.from("victory_conditions").insert(payload(next) as any);
      if (error) throw error;
    },
    onSuccess: () => {
      setAdding(false);
      setDraft(blank);
      invalidate();
      toast.success("Condition saved.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async (row: VictoryCondition) => {
      const body = payload(row.sort_order) as any;
      delete body.event_id;
      const { error } = await supabase.from("victory_conditions").update(body).eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast.success("Condition updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const duplicate = useMutation({
    mutationFn: async (row: VictoryCondition) => {
      const { error } = await supabase.from("victory_conditions").insert({
        event_id: eventId,
        name: `${row.name} (copy)`,
        tier: row.tier,
        winner_faction_id: row.winner_faction_id,
        flavour: row.flavour,
        check_from_turn: row.check_from_turn,
        post_ids: row.post_ids,
        post_delay_seconds: row.post_delay_seconds,
        auto_check: row.auto_check as any,
        sort_order: row.sort_order + 1,
        enabled: row.enabled,
      } as any);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const toggle = useMutation({
    mutationFn: async (row: VictoryCondition) => {
      const { error } = await supabase
        .from("victory_conditions")
        .update({ enabled: !row.enabled })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("victory_conditions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  function moveLink(from: number, to: number) {
    setDraft((current) => {
      const ids = [...current.postIds];
      if (to < 0 || to >= ids.length) return current;
      const [moved] = ids.splice(from, 1);
      if (!moved) return current;
      ids.splice(to, 0, moved);
      return { ...current, postIds: ids };
    });
  }

  const editor = (onSave: () => void, onCancel: () => void) => (
    <div className="panel space-y-4 p-5">
      <div className="space-y-2">
        <Label className="text-base">Name</Label>
        <Input
          className="h-13 text-lg"
          aria-label="Condition name"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder="Chaos Major Victory"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Tier</Label>
          <Select
            value={draft.tier}
            onValueChange={(value) => setDraft({ ...draft, tier: value as VictoryTier })}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Tier">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["major", "minor", "draw"] as VictoryTier[]).map((tier) => (
                <SelectItem key={tier} value={tier} className="text-lg">
                  {tierNames[tier]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label className="text-base">Winning faction</Label>
          <Select
            value={draft.winner}
            onValueChange={(value) => setDraft({ ...draft, winner: value })}
          >
            <SelectTrigger className="!h-13 text-lg" aria-label="Winning faction">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none" className="text-lg">
                Nobody (a draw)
              </SelectItem>
              {(factions.data ?? []).map((faction) => (
                <SelectItem key={faction.id} value={faction.id} className="text-lg">
                  {faction.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-base">Flavour line</Label>
        <Input
          className="h-13 text-lg"
          aria-label="Flavour line"
          value={draft.flavour}
          onChange={(e) => setDraft({ ...draft, flavour: e.target.value })}
          placeholder="The spine is broken and the gates stand open."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base">Checkable from turn</Label>
          <Input
            className="h-13 text-lg"
            aria-label="Checkable from turn"
            inputMode="numeric"
            value={draft.checkFrom}
            onChange={(e) => setDraft({ ...draft, checkFrom: e.target.value })}
            placeholder="Any turn"
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base">Seconds between dispatches</Label>
          <Input
            className="h-13 text-lg"
            aria-label="Seconds between dispatches"
            inputMode="numeric"
            value={draft.delay}
            onChange={(e) => setDraft({ ...draft, delay: e.target.value })}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <Label className="text-base">Available to declare</Label>
        <Switch
          checked={draft.enabled}
          onCheckedChange={(checked) => setDraft({ ...draft, enabled: checked })}
          aria-label="Available to declare"
        />
      </div>

      <div className="space-y-3">
        <p className="text-gothic text-sm text-accent">Dispatches fired on declaration</p>
        {draft.postIds.length === 0 ? (
          <p className="text-base text-muted-foreground">None linked yet.</p>
        ) : (
          <ol className="space-y-2">
            {draft.postIds.map((id, position) => {
              const post = (posts.data ?? []).find((row: any) => row.id === id);
              return (
                <li key={id} className="flex items-center gap-3 rounded-md border border-border p-3">
                  <span className="text-gothic text-lg text-accent">{position + 1}</span>
                  <span className="flex-1 text-lg text-foreground">
                    {post?.title ?? "Missing dispatch"}
                  </span>
                  <Button
                    variant="ghost"
                    className="h-11"
                    aria-label="Move up"
                    onClick={() => moveLink(position, position - 1)}
                  >
                    <ArrowUp className="size-5" aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-11"
                    aria-label="Move down"
                    onClick={() => moveLink(position, position + 1)}
                  >
                    <ArrowDown className="size-5" aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-11 text-destructive"
                    aria-label="Unlink dispatch"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        postIds: draft.postIds.filter((value) => value !== id),
                      })
                    }
                  >
                    <Trash2 className="size-5" aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ol>
        )}

        <Select
          value=""
          onValueChange={(value) =>
            setDraft((current) =>
              current.postIds.includes(value)
                ? current
                : { ...current, postIds: [...current.postIds, value] },
            )
          }
        >
          <SelectTrigger className="!h-13 text-lg" aria-label="Link a draft dispatch">
            <SelectValue placeholder="Link a draft dispatch" />
          </SelectTrigger>
          <SelectContent>
            {draftPosts.length === 0 && (
              <SelectItem value="none" disabled className="text-lg">
                No drafts waiting
              </SelectItem>
            )}
            {draftPosts.map((post: any) => (
              <SelectItem key={post.id} value={post.id} className="text-lg">
                {post.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        <Label className="text-base">Auto-check (optional)</Label>
        {draft.autoStale && (
          <p className="text-base text-destructive">
            The saved auto-check isn't in a shape this editor understands, so it will be removed on
            save. Rebuild it below if you still want one.
          </p>
        )}
        <Select
          value={draft.autoKind}
          onValueChange={(value) =>
            setDraft({ ...draft, autoKind: value as AutoCheckKind, autoStale: false })
          }
        >
          <SelectTrigger className="!h-13 text-lg" aria-label="Auto-check type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none" className="text-lg">
              No auto-check
            </SelectItem>
            <SelectItem value="tracker_state_count" className="text-lg">
              Count board items in a state
            </SelectItem>
            <SelectItem value="points_lead" className="text-lg">
              A faction leads on points
            </SelectItem>
          </SelectContent>
        </Select>

        {draft.autoKind === "tracker_state_count" && (
          <div className="space-y-4 rounded-md border border-border p-4">
            <div className="space-y-2">
              <Label className="text-base">Tracker</Label>
              <Select
                value={draft.autoTracker}
                onValueChange={(value) =>
                  setDraft({ ...draft, autoTracker: value, autoStates: [] })
                }
              >
                <SelectTrigger className="!h-13 text-lg" aria-label="Auto-check tracker">
                  <SelectValue placeholder="Pick a tracker" />
                </SelectTrigger>
                <SelectContent>
                  {(trackers.data ?? []).length === 0 && (
                    <SelectItem value="none" disabled className="text-lg">
                      No trackers on this event
                    </SelectItem>
                  )}
                  {(trackers.data ?? []).map((tracker) => (
                    <SelectItem key={tracker.id} value={tracker.name} className="text-lg">
                      {tracker.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {draft.autoTracker && (
              <>
                <div className="space-y-2">
                  <Label className="text-base">States to count</Label>
                  {autoTrackerStates.length === 0 ? (
                    <p className="text-base text-muted-foreground">
                      This tracker has no states configured.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {autoTrackerStates.map((state) => {
                        const selected = draft.autoStates.includes(state.key);
                        return (
                          <button
                            key={state.key}
                            type="button"
                            aria-pressed={selected}
                            className={
                              selected
                                ? "rounded-full bg-accent px-4 py-2 text-base text-accent-foreground"
                                : "rounded-full border border-border px-4 py-2 text-base text-foreground"
                            }
                            onClick={() =>
                              setDraft((current) => ({
                                ...current,
                                autoStates: current.autoStates.includes(state.key)
                                  ? current.autoStates.filter((key) => key !== state.key)
                                  : [...current.autoStates, state.key],
                              }))
                            }
                          >
                            {state.label}
                          </button>
                        );
                      })}
                      {draft.autoStates
                        .filter((key) => !autoTrackerStates.some((state) => state.key === key))
                        .map((key) => (
                          <button
                            key={key}
                            type="button"
                            title="This tracker no longer has this state — tap to remove."
                            aria-label="This tracker no longer has this state — tap to remove."
                            className="rounded-full border border-destructive px-4 py-2 text-base text-destructive line-through decoration-destructive/60"
                            onClick={() =>
                              setDraft((current) => ({
                                ...current,
                                autoStates: current.autoStates.filter((value) => value !== key),
                              }))
                            }
                          >
                            {key}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-base">Compared as</Label>
                    <Select
                      value={draft.autoOp}
                      onValueChange={(value) => setDraft({ ...draft, autoOp: value as AutoCheckOp })}
                    >
                      <SelectTrigger className="!h-13 text-lg" aria-label="Auto-check comparison">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {autoOps.map((op) => (
                          <SelectItem key={op} value={op} className="text-lg">
                            {opLabels[op]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-base">Item count</Label>
                    <Input
                      className="h-13 text-lg"
                      aria-label="Auto-check item count"
                      inputMode="numeric"
                      value={draft.autoCount}
                      onChange={(e) => setDraft({ ...draft, autoCount: e.target.value })}
                    />
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {autoTrackerRow
                    ? `“${autoTrackerRow.name}” has ${autoTrackerRow.itemRows.length} item(s) on the board.`
                    : "Pick the tracker first."}
                </p>
                {autoCheckProblems(draftAutoCheck(), trackerMetas).map((problem) => (
                  <p key={problem} className="text-base text-destructive">
                    {problem}
                  </p>
                ))}
              </>
            )}
          </div>
        )}

        {draft.autoKind === "points_lead" && (
          <div className="space-y-2">
            <Label className="text-base">Faction</Label>
            <Select
              value={draft.autoFaction}
              onValueChange={(value) => setDraft({ ...draft, autoFaction: value })}
            >
              <SelectTrigger className="!h-13 text-lg" aria-label="Auto-check faction">
                <SelectValue placeholder="Pick a faction" />
              </SelectTrigger>
              <SelectContent>
                {(factions.data ?? []).map((faction) => (
                  <SelectItem key={faction.id} value={faction.name} className="text-lg">
                    {faction.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <p className="text-sm text-muted-foreground">
          Only ever shows a “Looks met” badge. Nothing declares itself.
        </p>
      </div>

      <div className="flex gap-3">
        <Button className="h-13 text-lg" onClick={onSave}>
          Save
        </Button>
        <Button variant="outline" className="h-13 text-lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {adding ? (
        editor(
          () => create.mutate(),
          () => {
            setAdding(false);
            setDraft(blank);
          },
        )
      ) : (
        <Button
          className="h-13 text-lg"
          onClick={() => {
            setEditingId(null);
            setDraft(blank);
            setAdding(true);
          }}
        >
          <Plus className="mr-2 size-5" aria-hidden /> New victory condition
        </Button>
      )}

      <ul className="space-y-4">
        {(conditions.data?.length ?? 0) === 0 && (
          <li className="text-lg text-muted-foreground">
            No victory conditions yet — the game has no ending until you write one.
          </li>
        )}
        {conditions.data?.map((row) =>
          editingId === row.id ? (
            <li key={row.id}>
              {editor(
                () => update.mutate(row),
                () => setEditingId(null),
              )}
            </li>
          ) : (
            <li key={row.id} className="panel space-y-3 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-2xl text-foreground">{row.name}</h3>
                <span className="text-gothic text-base text-accent">{tierNames[row.tier]}</span>
              </div>
              <p className="text-base text-muted-foreground">
                {(factions.data ?? []).find((faction) => faction.id === row.winner_faction_id)
                  ?.name ?? "No winner"}
                {row.check_from_turn !== null && ` · from turn ${row.check_from_turn}`}
                {!row.enabled && " · disabled"}
              </p>
              {row.flavour && <p className="text-lg text-foreground">{row.flavour}</p>}
              {row.auto_check != null && (
                <p className="text-base text-muted-foreground">
                  Auto-check: <AutoCheckNote check={row.auto_check} trackers={trackerMetas} />
                </p>
              )}

              <div>
                <p className="text-gothic text-sm text-accent">
                  Firing order ({row.post_ids?.length ?? 0}) · {row.post_delay_seconds}s apart
                </p>
                <ol className="mt-1 space-y-1">
                  {(row.post_ids ?? []).map((id, position) => (
                    <li key={id} className="text-lg text-foreground">
                      {position + 1} ·{" "}
                      {(posts.data ?? []).find((post: any) => post.id === id)?.title ??
                        "Missing dispatch"}
                    </li>
                  ))}
                  {(row.post_ids?.length ?? 0) === 0 && (
                    <li className="text-base text-muted-foreground">Nothing linked</li>
                  )}
                </ol>
              </div>

              <div className="flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  className="h-12 text-base"
                  onClick={() => {
                    setAdding(false);
                    setDraft(toDraft(row));
                    setEditingId(row.id);
                  }}
                >
                  <Pencil className="mr-2 size-4" aria-hidden /> Edit
                </Button>
                <Button
                  variant="outline"
                  className="h-12 text-base"
                  onClick={() => duplicate.mutate(row)}
                >
                  <Copy className="mr-2 size-4" aria-hidden /> Duplicate
                </Button>
                <Button
                  variant="outline"
                  className="h-12 text-base"
                  onClick={() => toggle.mutate(row)}
                >
                  {row.enabled ? "Disable" : "Enable"}
                </Button>
                <Button
                  variant="ghost"
                  className="h-12 text-destructive"
                  onClick={() => remove.mutate(row.id)}
                  aria-label={`Delete ${row.name}`}
                >
                  <Trash2 className="size-5" aria-hidden />
                </Button>
              </div>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
