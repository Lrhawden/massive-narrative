import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type EventCaps = {
  player_cap_enabled: boolean;
  player_cap: number | null;
  player_turn_cap_enabled: boolean;
  player_turn_cap: number | null;
  player_share_cap_enabled: boolean;
  player_share_cap: number | null;
  faction_cap_enabled: boolean;
  faction_cap: number | null;
};

export type Headroom = {
  player_total: number;
  player_cap: number | null;
  player_remaining: number | null;
  turn_total: number;
  turn_cap: number | null;
  turn_remaining: number | null;
  share_pct: number | null;
  share_cap: number | null;
  share_remaining: number | null;
  faction_total: number;
  faction_cap: number | null;
  faction_remaining: number | null;
  allowance: number | null;
  binding_limit: string | null;
};

export const capsColumns =
  "player_cap_enabled, player_cap, player_turn_cap_enabled, player_turn_cap, " +
  "player_share_cap_enabled, player_share_cap, faction_cap_enabled, faction_cap";

export function anyCapEnabled(caps?: EventCaps | null) {
  return Boolean(
    caps &&
      (caps.player_cap_enabled ||
        caps.player_turn_cap_enabled ||
        caps.player_share_cap_enabled ||
        caps.faction_cap_enabled),
  );
}

export function useEventCaps(eventId: string) {
  return useQuery({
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
}

export type CapUsageRow = {
  id: string;
  display_name: string;
  faction_id: string | null;
  factionName: string | null;
  cap_override: number | null;
  total: number;
  cap: number | null;
  sharePct: number | null;
  refused: number;
};

/** Per-player points against their cap, for the DM's usage table. */
export function useCapUsage(eventId: string) {
  return useQuery({
    queryKey: ["cap-usage", eventId],
    queryFn: async () => {
      const [caps, players, scores, claims] = await Promise.all([
        supabase.from("events").select(capsColumns).eq("id", eventId).single(),
        supabase
          .from("players")
          .select("id, display_name, faction_id, cap_override, factions(name)")
          .eq("event_id", eventId)
          .order("display_name"),
        supabase.from("score_events").select("player_id, faction_id, points").eq("event_id", eventId),
        supabase
          .from("objective_claims")
          .select("player_id, points_refused")
          .eq("event_id", eventId)
          .eq("status", "approved"),
      ]);
      if (caps.error) throw caps.error;
      if (players.error) throw players.error;
      if (scores.error) throw scores.error;
      if (claims.error) throw claims.error;

      const eventCaps = caps.data as unknown as EventCaps;
      const scoreRows = scores.data ?? [];

      const rows: CapUsageRow[] = (players.data ?? []).map((player: any) => {
        const total = scoreRows
          .filter((row) => row.player_id === player.id)
          .reduce((sum, row) => sum + (row.points ?? 0), 0);
        const factionTotal = player.faction_id
          ? scoreRows
              .filter((row) => row.faction_id === player.faction_id)
              .reduce((sum, row) => sum + (row.points ?? 0), 0)
          : 0;
        const refused = (claims.data ?? [])
          .filter((row: any) => row.player_id === player.id)
          .reduce((sum: number, row: any) => sum + (row.points_refused ?? 0), 0);
        return {
          id: player.id,
          display_name: player.display_name,
          faction_id: player.faction_id,
          factionName: player.factions?.name ?? null,
          cap_override: player.cap_override ?? null,
          total,
          cap: eventCaps.player_cap_enabled
            ? (player.cap_override ?? eventCaps.player_cap ?? null)
            : null,
          sharePct:
            factionTotal > 0 ? Math.round((total / factionTotal) * 1000) / 10 : null,
          refused,
        };
      });

      return { caps: eventCaps, rows };
    },
  });
}

/** Exact headroom for one player, straight from the database. */
export function usePlayerHeadroom(eventId: string, playerId: string | null, turn: number) {
  return useQuery({
    queryKey: ["headroom", eventId, playerId, turn],
    enabled: Boolean(playerId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("score_headroom", {
        _event_id: eventId,
        _player_id: playerId!,
        _turn: turn,
      });
      if (error) throw error;
      return data as unknown as Headroom;
    },
  });
}

export const bindingLabels: Record<string, string> = {
  player: "their event cap",
  turn: "their cap for this turn",
  share: "their share of the faction score",
  faction: "the faction cap",
};

/** Plain-language line describing what an award of `points` will actually do. */
export function awardPreview(headroom: Headroom | undefined, points: number, name: string) {
  if (!headroom) return null;
  const allowance = headroom.allowance;
  const capLine =
    headroom.player_cap !== null ? `${headroom.player_total}/${headroom.player_cap}` : null;
  if (allowance === null) {
    return capLine ? `${name}: ${capLine}` : null;
  }
  if (allowance <= 0) {
    return `${name}: at cap — this claim will award 0 points`;
  }
  if (allowance < points) {
    return `${name}: ${capLine ?? headroom.player_total} — this claim awards ${allowance} of ${points}`;
  }
  return `${name}: ${capLine ?? headroom.player_total} — this claim awards all ${points}`;
}
