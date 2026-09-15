import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const MEDIA_BUCKET = "campaign-media";

export type MediaRow = {
  id: string;
  event_id: string;
  storage_path: string | null;
  ref?: string | null;
  pending_upload?: boolean;
  kind: string;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  file_size: number | null;
  caption: string | null;
  alt_text: string | null;
  created_at: string;
};

export type SenderRow = {
  id: string;
  event_id: string;
  name: string;
  title: string | null;
  avatar_media_id: string | null;
  accent_colour: string;
  faction_id: string | null;
};

function kindFor(file: File): MediaRow["kind"] {
  if (file.type === "image/gif") return "gif";
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "image";
}

/** Reads pixel size for images and duration for video/audio, best effort. */
async function probe(file: File, kind: string) {
  const url = URL.createObjectURL(file);
  try {
    if (kind === "image" || kind === "gif") {
      const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve(null);
        img.src = url;
      });
      return { width: size?.width ?? null, height: size?.height ?? null, duration_ms: null };
    }
    const el = document.createElement(kind === "audio" ? "audio" : "video");
    const meta = await new Promise<{ duration: number; width: number; height: number } | null>(
      (resolve) => {
        el.onloadedmetadata = () =>
          resolve({
            duration: el.duration,
            width: (el as HTMLVideoElement).videoWidth ?? 0,
            height: (el as HTMLVideoElement).videoHeight ?? 0,
          });
        el.onerror = () => resolve(null);
        el.src = url;
      },
    );
    return {
      width: meta?.width || null,
      height: meta?.height || null,
      duration_ms:
        meta && Number.isFinite(meta.duration) ? Math.round(meta.duration * 1000) : null,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uploads a file into the event's folder and records it in the media library. */
export async function uploadMedia(eventId: string, file: File, alt?: string) {
  const kind = kindFor(file);
  const details = await probe(file, kind);
  const extension = file.name.includes(".") ? file.name.split(".").pop() : "bin";
  const path = `${eventId}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, file, file.type ? { contentType: file.type } : undefined);
  if (uploadError) throw uploadError;

  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("media")
    .insert({
      event_id: eventId,
      uploaded_by: user.user?.id ?? null,
      storage_path: path,
      kind,
      mime_type: file.type || null,
      file_size: file.size,
      alt_text: alt?.trim() || null,
      ...details,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as MediaRow;
}

export async function deleteMedia(row: MediaRow) {
  if (row.storage_path) await supabase.storage.from(MEDIA_BUCKET).remove([row.storage_path]);
  const { error } = await supabase.from("media").delete().eq("id", row.id);
  if (error) throw error;
}

/** True when the row came from an imported pack and still has no file. */
export function isPlaceholder(row: MediaRow) {
  return Boolean(row.pending_upload) || !row.storage_path;
}

/** Attaches a file to an existing placeholder row instead of creating a new one. */
export async function attachFileToMedia(row: MediaRow, file: File) {
  const kind = kindFor(file);
  const details = await probe(file, kind);
  const extension = file.name.includes(".") ? file.name.split(".").pop() : "bin";
  const path = `${row.event_id}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, file, file.type ? { contentType: file.type } : undefined);
  if (uploadError) throw uploadError;

  const { error } = await supabase
    .from("media")
    .update({
      storage_path: path,
      pending_upload: false,
      kind,
      mime_type: file.type || null,
      file_size: file.size,
      ...details,
    })
    .eq("id", row.id);
  if (error) throw error;
}

export function useEventMedia(eventId: string | undefined) {
  return useQuery({
    queryKey: ["media", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("media")
        .select("*")
        .eq("event_id", eventId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as MediaRow[];
    },
  });
}

export function useEventSenders(eventId: string | undefined) {
  return useQuery({
    queryKey: ["senders", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("senders")
        .select("id, event_id, name, title, avatar_media_id, accent_colour, faction_id")
        .eq("event_id", eventId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as SenderRow[];
    },
  });
}

/** Signed URLs for private media, keyed by storage path. */
export function useMediaUrls(paths: (string | null)[]) {
  const key = [...new Set(paths.filter((path): path is string => Boolean(path)))].sort();
  return useQuery({
    queryKey: ["media-urls", key],
    enabled: key.length > 0,
    staleTime: 45 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(MEDIA_BUCKET)
        .createSignedUrls(key, 60 * 60);
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const row of data ?? []) {
        if (row.path && row.signedUrl) map[row.path] = row.signedUrl;
      }
      return map;
    },
  });
}
