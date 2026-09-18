import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Eye, GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PickField } from "./EffectLibraryTab";
import { useEventFactions } from "./hooks";
import { useEventMedia } from "./media";
import { RuleCard } from "./RuleCard";
import {
  groupByCategory,
  parseBulkRules,
  ruleCategories,
  ruleCategoryLabels,
  ruleVisibilities,
  statPairs,
  type RuleEntry,
  type StatPair,
  useStaffRules,
} from "./rules";

type Draft = {
  title: string;
  summary: string;
  category: string;
  body: string;
  visibility: string;
  factionId: string;
  availableFromTurn: string;
  mediaId: string;
  pinned: boolean;
  stats: StatPair[];
};

const emptyDraft: Draft = {
  title: "",
  summary: "",
  category: "general",
  body: "",
  visibility: "public",
  factionId: "",
  availableFromTurn: "",
  mediaId: "",
  pinned: false,
  stats: [],
};

function draftFrom(entry: RuleEntry): Draft {
  return {
    title: entry.title,
    summary: entry.summary ?? "",
    category: entry.category,
    body: entry.body,
    visibility: entry.visibility,
    factionId: entry.faction_id ?? "",
    availableFromTurn: entry.available_from_turn === null ? "" : String(entry.available_from_turn),
    mediaId: entry.media_id ?? "",
    pinned: entry.pinned,
    stats: statPairs(entry.stat_block),
  };
}

function draftToRow(draft: Draft, eventId: string, sortOrder: number) {
  return {
    event_id: eventId,
    title: draft.title.trim(),
    summary: draft.summary.trim() || null,
    category: draft.category,
    body: draft.body.trim(),
    visibility: draft.visibility,
    faction_id: draft.visibility === "faction" ? draft.factionId || null : null,
    available_from_turn:
      draft.availableFromTurn.trim() === "" ? null : Number(draft.availableFromTurn),
    media_id: draft.mediaId || null,
    pinned: draft.pinned,
    sort_order: sortOrder,
    stat_block: draft.stats.filter((pair) => pair.label.trim() || pair.value.trim()),
  };
}

export function RulesTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const rules = useStaffRules(eventId);
  const factions = useEventFactions(eventId);
  const media = useEventMedia(eventId);

  const [draft, setDraft] = useState<Draft>({ ...emptyDraft });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState("");
  const [bulkCategory, setBulkCategory] = useState("general");
  const [dragId, setDragId] = useState<string | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["rules", eventId] });
    queryClient.invalidateQueries({ queryKey: ["player-rules", eventId] });
  };

  const entries = rules.data ?? [];

  const save = useMutation({
    mutationFn: async ({ id, value }: { id: string | null; value: Draft }) => {
      if (!value.title.trim()) throw new Error("Give the rule a title");
      if (!value.body.trim()) throw new Error("Write the rule itself");
      const sortOrder =
        id === null
          ? entries.filter((entry) => entry.category === value.category).length
          : (entries.find((entry) => entry.id === id)?.sort_order ?? 0);
      const row = draftToRow(value, eventId, sortOrder);
      if (id === null) {
        const { error } = await supabase.from("rules_entries").insert(row as never);
        if (error) throw error;
      } else {
        const { event_id: _drop, ...update } = row;
        const { error } = await supabase
          .from("rules_entries")
          .update(update as never)
          .eq("id", id);
        if (error) throw error;
      }
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.id ? "Rule updated." : "Rule added.");
      if (variables.id === null) setDraft({ ...emptyDraft });
      setEditingId(null);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const duplicate = useMutation({
    mutationFn: async (entry: RuleEntry) => {
      const row = draftToRow(draftFrom(entry), eventId, entry.sort_order + 1);
      row.title = `${entry.title} (copy)`;
      const { error } = await supabase.from("rules_entries").insert(row as never);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Copied — edit the copy.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggle = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const { error } = await supabase.from("rules_entries").update({ enabled }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("rules_entries").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rule deleted.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const reorder = useMutation({
    mutationFn: async (ordered: RuleEntry[]) => {
      for (const [index, entry] of ordered.entries()) {
        const { error } = await supabase
          .from("rules_entries")
          .update({ sort_order: index })
          .eq("id", entry.id);
        if (error) throw error;
      }
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const bulkImport = useMutation({
    mutationFn: async () => {
      const parsed = parseBulkRules(bulkText);
      if (parsed.length === 0) throw new Error("Nothing to import — separate entries with ---");
      const base = entries.filter((entry) => entry.category === bulkCategory).length;
      const rows = parsed.map((entry, index) => ({
        event_id: eventId,
        category: bulkCategory,
        title: entry.title,
        body: entry.body || entry.title,
        sort_order: base + index,
      }));
      const { error } = await supabase.from("rules_entries").insert(rows as never);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (count) => {
      setBulkText("");
      toast.success(`${count} rule${count === 1 ? "" : "s"} added.`);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function dropOn(group: RuleEntry[], targetId: string) {
    if (!dragId || dragId === targetId) return;
    const from = group.findIndex((entry) => entry.id === dragId);
    const to = group.findIndex((entry) => entry.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...group];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    setDragId(null);
    reorder.mutate(next);
  }

  const groups = groupByCategory(entries);
  const previewEntry = entries.find((entry) => entry.id === previewId);
  const previewMedia = previewEntry?.media_id
    ? (media.data ?? []).find((row) => row.id === previewEntry.media_id)
    : undefined;

  return (
    <div className="space-y-8">
      <section className="panel p-5">
        <h3 className="text-xl text-foreground">New house rule</h3>
        <p className="mt-1 text-base text-muted-foreground">
          Terrain, weapons, model types, NPCs — anything the table needs to look up.
        </p>
        <RuleEditor
          value={draft}
          onChange={setDraft}
          eventId={eventId}
          factions={factions.data ?? []}
          idPrefix="new"
        />
        <Button
          className="mt-5 h-13 w-full text-lg"
          disabled={save.isPending}
          onClick={() => save.mutate({ id: null, value: draft })}
        >
          <Plus className="mr-2 size-5" aria-hidden /> Add rule
        </Button>
      </section>

      <section className="panel p-5">
        <h3 className="text-xl text-foreground">Paste several at once</h3>
        <p className="mt-1 text-base text-muted-foreground">
          Separate entries with a line of <span className="font-mono">---</span>. The first line of
          each becomes the title, the rest the rule.
        </p>
        <div className="mt-4 space-y-4">
          <Textarea
            className="min-h-40 font-mono text-base"
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"Toxic Sump\nAny model ending its move here takes a mortal wound.\n---\nRuined Spire\nGives a 5+ cover save."}
          />
          <div className="sm:w-56">
            <PickField
              label="Category for the batch"
              value={bulkCategory}
              options={ruleCategories}
              onChange={setBulkCategory}
            />
          </div>
          <Button
            variant="outline"
            className="h-13 w-full text-lg"
            disabled={bulkImport.isPending || !bulkText.trim()}
            onClick={() => bulkImport.mutate()}
          >
            Import pasted rules
          </Button>
        </div>
      </section>

      {previewEntry && (
        <section className="panel p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-gothic text-sm text-accent">Player preview</p>
            <Button variant="ghost" className="h-11 text-base" onClick={() => setPreviewId(null)}>
              <X className="mr-2 size-4" aria-hidden /> Close
            </Button>
          </div>
          <div className="mt-3">
            <RuleCard entry={previewEntry} media={previewMedia} defaultOpen />
          </div>
        </section>
      )}

      {entries.length === 0 && (
        <p className="text-lg text-muted-foreground">
          No house rules yet. Players see no Rules section until you add one.
        </p>
      )}

      {groups.map((group) => (
        <section key={group.category}>
          <h3 className="text-2xl text-foreground">
            {ruleCategoryLabels[group.category] ?? group.category}
          </h3>
          <ul className="mt-3 space-y-3">
            {group.entries.map((entry) => (
              <li
                key={entry.id}
                className="panel p-4"
                draggable
                onDragStart={() => setDragId(entry.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dropOn(group.entries, entry.id)}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <GripVertical className="mt-1 size-5 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
                  <div className="min-w-48 flex-1">
                    <p className="text-lg text-foreground">
                      {entry.pinned && <span className="text-accent">★ </span>}
                      {entry.title}
                    </p>
                    <p className="text-base text-muted-foreground">
                      {entry.summary ?? "No summary"} · {entry.visibility}
                      {entry.available_from_turn !== null && ` · from turn ${entry.available_from_turn}`}
                      {!entry.enabled && " · hidden from players"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="h-11 text-base"
                      onClick={() => setPreviewId(previewId === entry.id ? null : entry.id)}
                    >
                      <Eye className="mr-2 size-4" aria-hidden /> Preview
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11 text-base"
                      onClick={() => setEditingId(editingId === entry.id ? null : entry.id)}
                    >
                      <Pencil className="mr-2 size-4" aria-hidden />
                      {editingId === entry.id ? "Close" : "Edit"}
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11 text-base"
                      onClick={() => duplicate.mutate(entry)}
                    >
                      <Copy className="mr-2 size-4" aria-hidden /> Duplicate
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11 text-base"
                      onClick={() => toggle.mutate({ id: entry.id, enabled: !entry.enabled })}
                    >
                      {entry.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11 text-base text-destructive"
                      onClick={() => {
                        if (window.confirm(`Delete "${entry.title}"? This cannot be undone.`)) {
                          remove.mutate(entry.id);
                        }
                      }}
                    >
                      <Trash2 className="mr-2 size-4" aria-hidden /> Delete
                    </Button>
                  </div>
                </div>
                {editingId === entry.id && (
                  <EditRule
                    entry={entry}
                    eventId={eventId}
                    factions={factions.data ?? []}
                    saving={save.isPending}
                    onSave={(value) => save.mutate({ id: entry.id, value })}
                    onCancel={() => setEditingId(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function EditRule({
  entry,
  eventId,
  factions,
  saving,
  onSave,
  onCancel,
}: {
  entry: RuleEntry;
  eventId: string;
  factions: { id: string; name: string }[];
  saving: boolean;
  onSave: (value: Draft) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState<Draft>(draftFrom(entry));
  return (
    <div className="mt-4 border-t border-border pt-4">
      <RuleEditor
        value={value}
        onChange={setValue}
        eventId={eventId}
        factions={factions}
        idPrefix={entry.id}
      />
      <div className="mt-4 flex gap-3">
        <Button className="h-13 flex-1 text-lg" disabled={saving} onClick={() => onSave(value)}>
          Save
        </Button>
        <Button variant="outline" className="h-13 text-lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function RuleEditor({
  value,
  onChange,
  eventId,
  factions,
  idPrefix,
}: {
  value: Draft;
  onChange: (value: Draft) => void;
  eventId: string;
  factions: { id: string; name: string }[];
  idPrefix: string;
}) {
  const media = useEventMedia(eventId);
  const set = (patch: Partial<Draft>) => onChange({ ...value, ...patch });

  return (
    <div className="mt-4 space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`title-${idPrefix}`} className="text-base">
          Title
        </Label>
        <Input
          id={`title-${idPrefix}`}
          className="h-13 text-lg"
          value={value.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="Toxic Sump"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`summary-${idPrefix}`} className="text-base">
          Summary (one line)
        </Label>
        <Input
          id={`summary-${idPrefix}`}
          className="h-13 text-lg"
          value={value.summary}
          onChange={(e) => set({ summary: e.target.value })}
          placeholder="Dangerous terrain, mortal wound on a 1"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`body-${idPrefix}`} className="text-base">
          The rule
        </Label>
        <Textarea
          id={`body-${idPrefix}`}
          className="min-h-36 text-lg"
          value={value.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="Use **bold** and *italics* for emphasis."
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <PickField
          label="Category"
          value={value.category}
          options={ruleCategories}
          onChange={(category) => set({ category })}
        />
        <PickField
          label="Who can see it"
          value={value.visibility}
          options={ruleVisibilities}
          onChange={(visibility) => set({ visibility })}
        />
      </div>

      {value.visibility === "faction" && (
        <div className="space-y-2">
          <Label className="text-base">Faction</Label>
          <select
            className="h-13 w-full rounded-md border border-border bg-card px-3 text-lg text-foreground"
            value={value.factionId}
            onChange={(e) => set({ factionId: e.target.value })}
            aria-label="Faction"
          >
            <option value="">Pick a faction</option>
            {factions.map((faction) => (
              <option key={faction.id} value={faction.id}>
                {faction.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`turn-${idPrefix}`} className="text-base">
            Available from turn (blank = start)
          </Label>
          <Input
            id={`turn-${idPrefix}`}
            className="h-13 text-lg"
            inputMode="numeric"
            value={value.availableFromTurn}
            onChange={(e) => set({ availableFromTurn: e.target.value.replace(/[^0-9]/g, "") })}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base">Image (optional)</Label>
          <select
            className="h-13 w-full rounded-md border border-border bg-card px-3 text-lg text-foreground"
            value={value.mediaId}
            onChange={(e) => set({ mediaId: e.target.value })}
            aria-label="Image"
          >
            <option value="">No image</option>
            {(media.data ?? [])
              .filter((row) => row.kind === "image" || row.kind === "gif")
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {row.caption ?? row.alt_text ?? row.kind}
                </option>
              ))}
          </select>
        </div>
      </div>

      <label className="flex items-center gap-3 text-lg text-foreground">
        <input
          type="checkbox"
          className="size-5"
          checked={value.pinned}
          onChange={(e) => set({ pinned: e.target.checked })}
        />
        Pin to the top of the players' rules
      </label>

      <div className="space-y-3 rounded-lg border border-border p-4">
        <p className="text-gothic text-sm text-accent">Stat block (optional)</p>
        {value.stats.map((pair, index) => (
          <div key={index} className="flex gap-2">
            <Input
              className="h-12 flex-1 text-lg"
              value={pair.label}
              aria-label={`Stat label ${index + 1}`}
              placeholder="M"
              onChange={(e) =>
                set({
                  stats: value.stats.map((row, i) =>
                    i === index ? { ...row, label: e.target.value } : row,
                  ),
                })
              }
            />
            <Input
              className="h-12 flex-1 text-lg"
              value={pair.value}
              aria-label={`Stat value ${index + 1}`}
              placeholder='6"'
              onChange={(e) =>
                set({
                  stats: value.stats.map((row, i) =>
                    i === index ? { ...row, value: e.target.value } : row,
                  ),
                })
              }
            />
            <Button
              variant="outline"
              className="h-12 text-base"
              aria-label={`Remove stat ${index + 1}`}
              onClick={() => set({ stats: value.stats.filter((_row, i) => i !== index) })}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          className="h-12 w-full text-base"
          onClick={() => set({ stats: [...value.stats, { label: "", value: "" }] })}
        >
          <Plus className="mr-2 size-4" aria-hidden /> Add stat
        </Button>
      </div>
    </div>
  );
}
