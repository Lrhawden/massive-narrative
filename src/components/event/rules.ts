import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const ruleCategories = [
  "terrain",
  "weapon",
  "unit",
  "npc",
  "mission",
  "general",
] as const;

export const ruleCategoryLabels: Record<string, string> = {
  terrain: "Terrain",
  weapon: "Weapons",
  unit: "Model types",
  npc: "NPCs",
  mission: "Missions",
  general: "General",
};

export const ruleVisibilities = ["public", "faction", "staff"] as const;

export type StatPair = { label: string; value: string };

export type RuleEntry = {
  id: string;
  event_id: string;
  category: string;
  title: string;
  summary: string | null;
  body: string;
  stat_block: StatPair[] | null;
  media_id: string | null;
  visibility: string;
  faction_id: string | null;
  available_from_turn: number | null;
  enabled: boolean;
  pinned: boolean;
  sort_order: number;
};

/** Reads a stat block defensively: it is DM-typed data, not a fixed shape. */
export function statPairs(value: unknown): StatPair[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => {
      const pair = row as { label?: unknown; value?: unknown };
      return {
        label: typeof pair?.label === "string" ? pair.label : "",
        value: typeof pair?.value === "string" ? pair.value : String(pair?.value ?? ""),
      };
    })
    .filter((pair) => pair.label.trim() || pair.value.trim());
}

export function normaliseRule(row: Record<string, unknown>): RuleEntry {
  return {
    ...(row as unknown as RuleEntry),
    stat_block: statPairs(row["stat_block"]),
  };
}

/** Staff view: everything in the event, in display order. */
export function useStaffRules(eventId: string) {
  return useQuery({
    queryKey: ["rules", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rules_entries")
        .select("*")
        .eq("event_id", eventId)
        .order("category")
        .order("sort_order")
        .order("title");
      if (error) throw error;
      return (data ?? []).map((row) => normaliseRule(row as Record<string, unknown>));
    },
  });
}

/** Player view: the database decides what is visible. */
export function usePlayerRules(eventId: string | undefined) {
  return useQuery({
    queryKey: ["player-rules", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rules_entries")
        .select("*")
        .eq("event_id", eventId!)
        .order("sort_order")
        .order("title");
      if (error) throw error;
      return (data ?? []).map((row) => normaliseRule(row as Record<string, unknown>));
    },
  });
}

export function groupByCategory(entries: RuleEntry[]) {
  return ruleCategories
    .map((category) => ({
      category,
      entries: entries.filter((entry) => entry.category === category),
    }))
    .filter((group) => group.entries.length > 0);
}

export function ruleMatches(entry: RuleEntry, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [entry.title, entry.summary ?? "", entry.body].some((field) =>
    field.toLowerCase().includes(needle),
  );
}

/** Splits a plain-text paste on lines of --- into title/body pairs. */
export function parseBulkRules(text: string) {
  return text
    .split(/^\s*-{3,}\s*$/m)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const lines = chunk.split(/\r?\n/);
      const title = (lines.shift() ?? "").trim();
      return { title, body: lines.join("\n").trim() };
    })
    .filter((entry) => entry.title);
}
