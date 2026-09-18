import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const claimLimits = [
  "per_player_once",
  "per_player_repeatable",
  "once_per_faction",
  "once_per_event",
] as const;

export const claimLimitLabels: Record<string, string> = {
  per_player_once: "Once each",
  per_player_repeatable: "Repeatable",
  once_per_faction: "Once per faction",
  once_per_event: "First only",
};

/** Pending results, objective claims and tracker requests, for the Approvals badge. */
export function usePendingApprovalCount(eventId: string) {
  return useQuery({
    queryKey: ["approval-count", eventId],
    queryFn: async () => {
      const [results, claims, trackers] = await Promise.all([
        supabase
          .from("results")
          .select("id, matches!inner(event_id)", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("matches.event_id", eventId),
        supabase
          .from("objective_claims")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("event_id", eventId),
        supabase
          .from("tracker_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending")
          .eq("event_id", eventId),
      ]);
      return (results.count ?? 0) + (claims.count ?? 0) + (trackers.count ?? 0);
    },
  });
}
