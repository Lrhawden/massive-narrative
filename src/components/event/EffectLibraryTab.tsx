import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Plus, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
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

export const categories = [
  "rule_modifier",
  "resource",
  "asset",
  "condition",
  "narrative",
] as const;
export const targetTypes = ["all", "faction", "player", "table"] as const;
export const visibilities = ["public", "faction", "player", "dm_only"] as const;

export function useDefinitions(eventId: string) {
  return useQuery({
    queryKey: ["definitions", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("effect_definitions")
        .select("*")
        .eq("event_id", eventId)
        .order("title");
      if (error) throw error;
      return data;
    },
  });
}

const emptyDraft = {
  title: "",
  body: "",
  category: "narrative",
  target_type: "all",
  default_start_turn: "1",
  default_duration: "",
  visibility: "public",
};

export function EffectLibraryTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const definitions = useDefinitions(eventId);
  const [draft, setDraft] = useState({ ...emptyDraft });
  const [editingId, setEditingId] = useState<string | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["definitions", eventId] });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        event_id: eventId,
        title: draft.title.trim(),
        body: draft.body.trim() || null,
        category: draft.category,
        target_type: draft.target_type,
        default_start_turn: Number(draft.default_start_turn) || 1,
        default_duration: draft.default_duration ? Number(draft.default_duration) : null,
        visibility: draft.visibility,
      };
      const { error } = editingId
        ? await supabase.from("effect_definitions").update(payload).eq("id", editingId)
        : await supabase.from("effect_definitions").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft({ ...emptyDraft });
      setEditingId(null);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const duplicate = useMutation({
    mutationFn: async (row: any) => {
      const { id, created_at, ...rest } = row;
      const { error } = await supabase
        .from("effect_definitions")
        .insert({ ...rest, title: `${row.title} (copy)` });
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("effect_definitions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <form
        className="panel space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim()) save.mutate();
        }}
      >
        <h3 className="text-xl text-foreground">
          {editingId ? "Edit preset" : "New effect preset"}
        </h3>

        <div className="space-y-2">
          <Label htmlFor="def-title" className="text-base">
            Title
          </Label>
          <Input
            id="def-title"
            className="h-13 text-lg"
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Orbital bombardment"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="def-body" className="text-base">
            Body
          </Label>
          <Textarea
            id="def-body"
            className="min-h-28 text-lg"
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            placeholder="Roll a D6 at the start of each battle round…"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <PickField
            label="Category"
            value={draft.category}
            options={categories}
            onChange={(value) => setDraft({ ...draft, category: value })}
          />
          <PickField
            label="Target"
            value={draft.target_type}
            options={targetTypes}
            onChange={(value) => setDraft({ ...draft, target_type: value })}
          />
          <PickField
            label="Visibility"
            value={draft.visibility}
            options={visibilities}
            onChange={(value) => setDraft({ ...draft, visibility: value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="def-start" className="text-base">
                Start turn
              </Label>
              <Input
                id="def-start"
                className="h-13 text-lg"
                inputMode="numeric"
                value={draft.default_start_turn}
                onChange={(e) => setDraft({ ...draft, default_start_turn: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="def-duration" className="text-base">
                Duration
              </Label>
              <Input
                id="def-duration"
                className="h-13 text-lg"
                inputMode="numeric"
                placeholder="∞"
                value={draft.default_duration}
                onChange={(e) => setDraft({ ...draft, default_duration: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <Button type="submit" size="lg" className="h-13 text-lg">
            <Plus className="mr-2 size-5" aria-hidden /> {editingId ? "Save preset" : "Add preset"}
          </Button>
          {editingId && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-13 text-lg"
              onClick={() => {
                setEditingId(null);
                setDraft({ ...emptyDraft });
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>

      <ul className="space-y-3">
        {definitions.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No presets yet.</li>
        )}
        {definitions.data?.map((definition) => (
          <li key={definition.id} className="panel p-5">
            <p className="text-gothic text-sm text-accent capitalize">
              {definition.category.replace("_", " ")} · {definition.target_type} ·{" "}
              {definition.visibility}
            </p>
            <h4 className="mt-1 text-xl text-foreground">{definition.title}</h4>
            {definition.body && (
              <p className="mt-2 text-lg text-muted-foreground">{definition.body}</p>
            )}
            <p className="mt-2 text-base text-muted-foreground">
              Turn {definition.default_start_turn} ·{" "}
              {definition.default_duration ? `${definition.default_duration} turns` : "permanent"}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => {
                  setEditingId(definition.id);
                  setDraft({
                    title: definition.title,
                    body: definition.body ?? "",
                    category: definition.category,
                    target_type: definition.target_type,
                    default_start_turn: String(definition.default_start_turn),
                    default_duration: definition.default_duration
                      ? String(definition.default_duration)
                      : "",
                    visibility: definition.visibility,
                  });
                }}
              >
                Edit
              </Button>
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => duplicate.mutate(definition)}
              >
                <Copy className="mr-2 size-5" aria-hidden /> Duplicate
              </Button>
              <Button
                variant="ghost"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(definition.id)}
                aria-label={`Delete ${definition.title}`}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PickField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-base">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="!h-13 text-lg" aria-label={label}>
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option} className="text-lg capitalize">
              {option.replace("_", " ")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
