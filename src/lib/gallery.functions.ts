import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type GalleryMoment = {
  id: string;
  caption: string | null;
  tag: string | null;
  turn: number;
  pinned: boolean;
  created_at: string;
  faction: string | null;
  faction_colour: string | null;
  player: string | null;
  media: {
    id: string;
    kind: string;
    storage_path: string | null;
    width: number | null;
    height: number | null;
    alt_text: string | null;
    url?: string | null;
  };
};

export type GalleryFeed = {
  event: { id: string; name: string; current_turn: number; status: string };
  factions: { id: string; name: string; colour: string; total: number }[];
  moments: GalleryMoment[];
  total: number;
} | null;

/**
 * Login-free photo gallery for the club, keyed on the same display token as the
 * hall screen. Private storage paths never leave the server — only signed links.
 */
export const getGalleryFeed = createServerFn({ method: "GET" })
  .inputValidator((input: { token: string }) => input)
  .handler(async ({ data }): Promise<GalleryFeed> => {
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

    const { data: feed, error } = await anon.rpc("gallery_feed", { _token: data.token });
    if (error) throw new Error(error.message);
    const payload = feed as unknown as GalleryFeed;
    if (!payload) return null;

    const paths = payload.moments
      .map((moment) => moment.media.storage_path)
      .filter((path): path is string => Boolean(path));

    if (paths.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed } = await supabaseAdmin.storage
        .from("campaign-media")
        .createSignedUrls(paths, 60 * 60 * 4);
      const map = new Map<string, string>();
      for (const row of signed ?? []) {
        if (row.path && row.signedUrl) map.set(row.path, row.signedUrl);
      }
      for (const moment of payload.moments) {
        if (moment.media.storage_path) {
          moment.media.url = map.get(moment.media.storage_path) ?? null;
        }
      }
    }

    for (const moment of payload.moments) moment.media.storage_path = null;
    return payload;
  });
