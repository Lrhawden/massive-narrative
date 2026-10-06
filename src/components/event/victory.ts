import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";

export type VictoryTier = "major" | "minor" | "draw";

export type VictoryCondition = {
  id: string;
  event_id: string;
  name: string;
  tier: VictoryTier;
  winner_faction_id: string | null;
  flavour: string | null;
  check_from_turn: number | null;
  post_ids: string[];
  post_delay_seconds: number;
  auto_check: AutoCheck | null;
  sort_order: number;
  enabled: boolean;
};

export type AutoCheck =
  | {
      type: "tracker_state_count";
      tracker: string;
      states: string[];
      op: "=" | ">=" | "<=" | ">" | "<";
      count: number;
    }
  | { type: "points_lead"; faction: string };

export type AutoCheckOp = Extract<AutoCheck, { type: "tracker_state_count" }>["op"];

export const tierLabels: Record<VictoryTier, string> = {
  major: "MAJOR VICTORY",
  minor: "MINOR VICTORY",
  draw: "DRAW",
};

export const tierNames: Record<VictoryTier, string> = {
  major: "Major victory",
  minor: "Minor victory",
  draw: "Draw",
};

export function useVictoryConditions(eventId: string) {
  return useQuery({
    queryKey: ["victory", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("victory_conditions")
        .select("*")
        .eq("event_id", eventId)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as VictoryCondition[];
    },
  });
}

export type EventConclusion = {
  final_turn: number | null;
  outcome_condition_id: string | null;
  outcome_turn: number | null;
  outcome_declared_at: string | null;
  current_turn: number;
  status: string;
};

export function useEventConclusion(eventId: string) {
  return useQuery({
    queryKey: ["conclusion", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select(
          "final_turn, outcome_condition_id, outcome_turn, outcome_declared_at, current_turn, status",
        )
        .eq("id", eventId)
        .single();
      if (error) throw error;
      return data as unknown as EventConclusion;
    },
  });
}

/** Draft dispatches are the only ones a condition may fire. */
export function useDraftPosts(eventId: string) {
  return useQuery({
    queryKey: ["draft-posts", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, title, status")
        .eq("event_id", eventId)
        .is("deleted_at", null)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type AutoCheckContext = {
  trackers: { name: string; items: { state: string }[] }[];
  standings: { name: string; total: number }[];
};

/**
 * Advisory only — a condition that reads as met still waits for the DM.
 * Returns null when the shape is unknown or the data it names is missing.
 */
export function evaluateAutoCheck(
  check: AutoCheck | null | undefined,
  context: AutoCheckContext,
): boolean | null {
  if (!check || typeof check !== "object") return null;

  if (check.type === "tracker_state_count") {
    const tracker = context.trackers.find((row) => row.name === check.tracker);
    if (!tracker) return null;
    const states = Array.isArray(check.states) ? check.states : [];
    const count = tracker.items.filter((item) => states.includes(item.state)).length;
    const target = Number(check.count);
    if (!Number.isFinite(target)) return null;
    switch (check.op) {
      case "=":
        return count === target;
      case ">=":
        return count >= target;
      case "<=":
        return count <= target;
      case ">":
        return count > target;
      case "<":
        return count < target;
      default:
        return null;
    }
  }

  if (check.type === "points_lead") {
    if (context.standings.length === 0) return null;
    const sorted = [...context.standings].sort((a, b) => b.total - a.total);
    const leader = sorted[0];
    if (!leader) return null;
    const runnerUp = sorted[1];
    if (runnerUp && runnerUp.total === leader.total) return false;
    return leader.name === check.faction;
  }

  return null;
}

export function describeAutoCheck(check: AutoCheck | null | undefined): string | null {
  if (!check || typeof check !== "object") return null;
  if (check.type === "tracker_state_count") {
    return `${check.tracker}: ${check.op} ${check.count} in ${(check.states ?? []).join(", ")}`;
  }
  if (check.type === "points_lead") {
    return `${check.faction} leads on points`;
  }
  return null;
}

/** What the auto-check editor needs to judge a check against live tracker data. */
export type TrackerMeta = { name: string; stateKeys: string[]; itemCount: number };

/**
 * Reasons a tracker_state_count check can never fire, judged against the
 * tracker's real name, state keys and item count. Empty for healthy checks
 * and for check types this does not cover.
 */
export function autoCheckProblems(
  check: AutoCheck | null | undefined,
  trackers: TrackerMeta[],
): string[] {
  if (!check || check.type !== "tracker_state_count") return [];
  const tracker = trackers.find((row) => row.name === check.tracker);
  if (!tracker) {
    return [
      `References tracker “${check.tracker}”, which this event does not have — this condition can never fire.`,
    ];
  }
  if (!Array.isArray(check.states)) {
    return ["Its state list is not a list, so no state can ever match — this condition can never fire."];
  }
  const unknownKeys = [...new Set(check.states.filter((key) => !tracker.stateKeys.includes(key)))];
  const problems = unknownKeys.map(
    (key) =>
      `References state “${key}”, which “${tracker.name}” does not have — this condition can never fire.`,
  );
  const target = Number(check.count);
  if (Number.isFinite(target) && target > tracker.itemCount) {
    problems.push(
      `Asks for ${check.count} item(s), but “${tracker.name}” only has ${tracker.itemCount} — this condition can never fire.`,
    );
  }
  return problems;
}
