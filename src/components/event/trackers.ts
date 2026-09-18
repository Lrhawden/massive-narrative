import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** A tracker's states are data, not code — never assume particular names. */
export type TrackerState = { key: string; label: string; colour: string };

export type TrackerValue = {
  faction_id: string;
  faction: string;
  colour: string;
  value: number;
};

export type TrackerItemView = {
  id: string;
  hidden: boolean;
  label: string | null;
  detail?: string | null;
  state: string | null;
  held_by?: string | null;
  held_by_name?: string | null;
  held_by_colour?: string | null;
  sort_order?: number;
};

export type TrackerView = {
  id: string;
  name: string;
  kind: "counter" | "item_set";
  scope: "faction" | "global";
  target: number | null;
  states: TrackerState[] | null;
  points_per_unit?: number | null;
  points_state?: string | null;
  values: TrackerValue[];
  global_value: number | null;
  items: TrackerItemView[];
};

export const trackerKinds = ["counter", "item_set"] as const;
export const trackerScopes = ["faction", "global"] as const;
export const trackerVisibilities = ["public", "faction", "staff"] as const;

export const trackerKindLabels: Record<string, string> = {
  counter: "Counter",
  item_set: "Set of things",
};

export const trackerVisibilityLabels: Record<string, string> = {
  public: "Everyone",
  faction: "Their own faction",
  staff: "Staff only",
};

export const starterStates: TrackerState[] = [
  { key: "unknown", label: "Unknown", colour: "#4A4A4A" },
  { key: "held", label: "Held", colour: "#3B6EA5" },
  { key: "contested", label: "Contested", colour: "#C89B4A" },
  { key: "lost", label: "Lost", colour: "#8B2635" },
];

export function statesOf(tracker: { states: unknown }): TrackerState[] {
  const raw = tracker.states;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is TrackerState =>
      Boolean(entry) && typeof (entry as TrackerState).key === "string",
  );
}

export function stateInfo(tracker: { states: unknown }, key: string | null | undefined) {
  if (!key) return null;
  return statesOf(tracker).find((state) => state.key === key) ?? null;
}

export function nextStateKey(tracker: { states: unknown }, current: string | null) {
  const states = statesOf(tracker);
  if (states.length === 0) return null;
  const at = states.findIndex((state) => state.key === current);
  return states[(at + 1) % states.length]!.key;
}

/** Everything a player is allowed to know about this event's trackers. */
export function usePlayerTrackers(eventId: string | null | undefined) {
  return useQuery({
    queryKey: ["player-trackers", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("player_trackers");
      if (error) throw error;
      return (data ?? []) as unknown as TrackerView[];
    },
  });
}

/** Staff view: every tracker on the event, with its values and items. */
export function useStaffTrackers(eventId: string) {
  return useQuery({
    queryKey: ["trackers", eventId],
    queryFn: async () => {
      const [{ data: trackers, error }, { data: values }, { data: items }] = await Promise.all([
        supabase
          .from("trackers")
          .select("*")
          .eq("event_id", eventId)
          .order("sort_order")
          .order("name"),
        supabase.from("tracker_values").select("tracker_id, faction_id, value"),
        supabase
          .from("tracker_items")
          .select("id, tracker_id, label, detail, state, held_by, hidden, sort_order")
          .order("sort_order"),
      ]);
      if (error) throw error;
      return (trackers ?? []).map((tracker) => ({
        ...tracker,
        valueRows: (values ?? []).filter((row) => row.tracker_id === tracker.id),
        itemRows: (items ?? []).filter((row) => row.tracker_id === tracker.id),
      }));
    },
  });
}

export type StaffTracker = NonNullable<ReturnType<typeof useStaffTrackers>["data"]>[number];
