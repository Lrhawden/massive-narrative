import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type DisplayMedia = {
  id?: string;
  kind: string;
  storage_path: string | null;
  caption?: string | null;
  alt_text?: string | null;
  url?: string | null;
};

export type DisplaySender = {
  name: string;
  title: string | null;
  accent_colour: string;
  avatar: DisplayMedia | null;
};

export type DisplayItem = {
  kind: "dispatch" | "score" | "effect" | "match" | "moment";
  id: string;
  pinned?: boolean;

  title?: string | null;
  body?: string | null;
  turn?: number | null;
  sent_at?: string | null;
  reveal_mode?: string;
  reveal_delay_ms?: number;
  sender?: DisplaySender | null;
  hero?: DisplayMedia | null;
  media?: DisplayMedia[];
  sealed?: boolean;
  points?: number;
  reason?: string | null;
  player?: string | null;
  faction?: string | null;
  faction_colour?: string | null;
  category?: string | null;
  status?: string | null;
  system?: string | null;
  mission?: string | null;
  participants?: {
    player: string;
    role: string;
    outcome: string | null;
    faction: string | null;
    faction_colour: string | null;
  }[];
};

export type RevealItem = {
  score_event_id: string;
  points: number;
  title: string;
  body: string | null;
  player: string | null;
  faction: string | null;
  faction_colour: string | null;
  turn: number | null;
};

export type DisplayTracker = {
  id: string;
  name: string;
  kind: "counter" | "item_set";
  scope: "faction" | "global";
  target: number | null;
  states: { key: string; label: string; colour: string }[] | null;
  values: { faction_id: string; faction: string; colour: string; value: number }[];
  global_value: number | null;
  items: {
    id: string;
    hidden: boolean;
    label: string | null;
    state: string | null;
    held_by_name: string | null;
    held_by_colour: string | null;
  }[];
};

export type DisplayOutcome = {
  id: string;
  name: string;
  tier: "major" | "minor" | "draw";
  flavour: string | null;
  faction: string | null;
  faction_colour: string | null;
  turn: number | null;
  declared_at: string | null;
};

export type DisplayFeed = {
  event: {
    id: string;
    name: string;
    current_turn: number;
    status: string;
    final_turn?: number | null;
    outcome?: DisplayOutcome | null;
  };
  factions: { id: string; name: string; colour: string; total: number }[];
  timeline: DisplayItem[];
  active_effects: { id: string; title: string; body: string | null; category: string }[];
  trackers: DisplayTracker[];
  reveal: RevealItem[] | null;
  next_token: string | null;
} | null;

/**
 * Public, session-free feed for the big-screen display. The database function
 * decides what may leave the campaign; this only turns private storage paths
 * into signed URLs so the screen needs no login.
 */
export const getDisplayFeed = createServerFn({ method: "GET" })
  .inputValidator((input: { token: string }) => input)
  .handler(async ({ data }): Promise<DisplayFeed> => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const anon = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
            headers.delete("Authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });

    const { data: feed, error } = await anon.rpc("display_feed", { _token: data.token });
    if (error) throw new Error(error.message);
    const payload = feed as unknown as DisplayFeed;
    if (!payload) return null;

    const paths = new Set<string>();
    for (const item of payload.timeline) {
      if (item.hero?.storage_path) paths.add(item.hero.storage_path);
      if (item.sender?.avatar?.storage_path) paths.add(item.sender.avatar.storage_path);
      for (const attachment of item.media ?? []) {
        if (attachment.storage_path) paths.add(attachment.storage_path);
      }
    }

    if (paths.size > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const list = [...paths];
      const { data: signed } = await supabaseAdmin.storage
        .from("campaign-media")
        .createSignedUrls(list, 60 * 60 * 4);
      const map = new Map<string, string>();
      for (const row of signed ?? []) {
        if (row.path && row.signedUrl) map.set(row.path, row.signedUrl);
      }
      for (const item of payload.timeline) {
        if (item.hero?.storage_path) item.hero.url = map.get(item.hero.storage_path) ?? null;
        if (item.sender?.avatar?.storage_path) {
          item.sender.avatar.url = map.get(item.sender.avatar.storage_path) ?? null;
        }
        for (const attachment of item.media ?? []) {
          if (attachment.storage_path) {
            attachment.url = map.get(attachment.storage_path) ?? null;
          }
        }
      }
    }

    // The screen never needs the private paths themselves, so they don't leave
    // the server — only the time-limited signed links do.
    for (const item of payload.timeline) {
      if (item.hero) item.hero.storage_path = null;
      if (item.sender?.avatar) item.sender.avatar.storage_path = null;
      for (const attachment of item.media ?? []) attachment.storage_path = null;
    }

    return payload;
  });
