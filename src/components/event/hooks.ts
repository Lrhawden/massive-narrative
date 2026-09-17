import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useEventFactions(eventId: string) {
  return useQuery({
    queryKey: ["factions", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("factions")
        .select("id, name, colour")
        .eq("event_id", eventId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useEventPlayers(eventId: string) {
  return useQuery({
    queryKey: ["players", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("id, display_name, login_code, faction_id, factions(name, colour)")
        .eq("event_id", eventId)
        .order("display_name");
      if (error) throw error;
      return data;
    },
  });
}

export function useEventSystems(eventId: string) {
  return useQuery({
    queryKey: ["systems", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_systems")
        .select("id, name")
        .eq("event_id", eventId)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });
}

export function useEventMatchList(eventId: string) {
  return useQuery({
    queryKey: ["match-list", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matches")
        .select("id, name")
        .eq("event_id", eventId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });
}
