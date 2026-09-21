import type { DisplayFeed } from "./display-feed.types";

function collectMediaObjects(value: unknown, media: Record<string, unknown>[] = []) {
  if (!value || typeof value !== "object") return media;
  if (Array.isArray(value)) {
    for (const entry of value) collectMediaObjects(entry, media);
    return media;
  }
  const record = value as Record<string, unknown>;
  if (typeof record["storage_path"] === "string" && record["storage_path"]) media.push(record);
  for (const entry of Object.values(record)) collectMediaObjects(entry, media);
  return media;
}

export async function getSignedDisplayFeed(token: string): Promise<DisplayFeed> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: feed, error } = await supabaseAdmin.rpc("display_feed", { _token: token });
  if (error) throw new Error(error.message);
  const payload = feed as unknown as DisplayFeed;
  if (!payload) return null;

  const media = collectMediaObjects(payload);
  const paths = [...new Set(media.map((entry) => entry["storage_path"]).filter(Boolean))] as string[];

  if (paths.length > 0) {
    const { data: signed } = await supabaseAdmin.storage
      .from("campaign-media")
      .createSignedUrls(paths, 60 * 60 * 2);
    const map = new Map<string, string>();
    for (const row of signed ?? []) {
      if (row.path && row.signedUrl) map.set(row.path, row.signedUrl);
    }
    for (const entry of media) {
      const path = entry["storage_path"];
      if (typeof path === "string") entry["url"] = map.get(path) ?? null;
    }
  }

  for (const entry of media) entry["storage_path"] = null;

  return payload;
}