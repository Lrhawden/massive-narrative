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
  /** Vox voice preset id; null when none is set or the column is not migrated yet. */
  voice_preset: string | null;
};

const SENDER_COLUMNS = "id, event_id, name, title, avatar_media_id, accent_colour, faction_id";

/** False once the database is known to lack senders.voice_preset (migration 0039 not applied). */
let senderVoiceColumn = true;

export function sendersHaveVoiceColumn() {
  return senderVoiceColumn;
}

const EXT_MIME: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
};

/** Best-known MIME type for a file, inferred from the extension when the browser gives none. */
export function resolveMimeType(file: File) {
  const declared = file.type?.trim();
  if (declared && declared !== "application/octet-stream") return declared;
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  return EXT_MIME[ext] ?? declared ?? "application/octet-stream";
}

export function kindForMime(mime: string): MediaRow["kind"] {
  if (mime === "image/gif") return "gif";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "image";
}

function kindFor(file: File): MediaRow["kind"] {
  return kindForMime(resolveMimeType(file));
}

/** "probably" | "maybe" | "" — whether this browser claims it can decode the type. */
export function canPlayMime(mime: string | null | undefined) {
  if (!mime) return "";
  if (typeof document === "undefined") return "";
  const el = document.createElement(mime.startsWith("audio/") ? "audio" : "video");
  try {
    return el.canPlayType(mime);
  } catch {
    return "";
  }
}

export const UNPLAYABLE_MESSAGE =
  "This browser can't play this file — it's probably HEVC/H.265. Convert to H.264 MP4 and try again.";

const PROBE_TIMEOUT_MS = 10_000;

/** Reads pixel size for images and duration for video/audio, best effort. Never hangs. */
async function probe(file: File, kind: string) {
  const url = URL.createObjectURL(file);
  try {
    if (kind === "image" || kind === "gif") {
      const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
        const done = (value: { width: number; height: number } | null) => {
          clearTimeout(timer);
          resolve(value);
        };
        const img = new Image();
        img.onload = () => done({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => done(null);
        img.src = url;
      });
      return { width: size?.width ?? null, height: size?.height ?? null, duration_ms: null };
    }
    const el = document.createElement(kind === "audio" ? "audio" : "video");
    const meta = await new Promise<{ duration: number; width: number; height: number } | null>(
      (resolve) => {
        const timer = setTimeout(() => resolve(null), PROBE_TIMEOUT_MS);
        const done = (value: { duration: number; width: number; height: number } | null) => {
          clearTimeout(timer);
          resolve(value);
        };
        el.preload = "metadata";
        el.onloadedmetadata = () =>
          done({
            duration: el.duration,
            width: (el as HTMLVideoElement).videoWidth ?? 0,
            height: (el as HTMLVideoElement).videoHeight ?? 0,
          });
        el.onerror = () => done(null);
        el.src = url;
      },
    );
    return {
      width: meta?.width || null,
      height: meta?.height || null,
      duration_ms:
        meta && Number.isFinite(meta.duration) ? Math.round(meta.duration * 1000) : null,
      ok: Boolean(meta),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * For video/audio: refuse files this browser cannot decode, so an undecodable
 * file is caught before it lands on a projector.
 */
async function assertPlayable(file: File, kind: string, mime: string) {
  if (kind !== "video" && kind !== "audio") return probe(file, kind);
  if (canPlayMime(mime) === "") throw new Error(UNPLAYABLE_MESSAGE);
  const details = await probe(file, kind);
  if ("ok" in details && details.ok === false) throw new Error(UNPLAYABLE_MESSAGE);
  return details;
}

/** Uploads a file into the event's folder and records it in the media library. */
export async function uploadMedia(eventId: string, file: File, alt?: string) {
  const mime = resolveMimeType(file);
  const kind = kindForMime(mime);
  const probed = await assertPlayable(file, kind, mime);
  const { width, height, duration_ms } = probed;
  const extension = file.name.includes(".") ? file.name.split(".").pop() : "bin";
  const path = `${eventId}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, file, { contentType: mime });
  if (uploadError) throw uploadError;

  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("media")
    .insert({
      event_id: eventId,
      uploaded_by: user.user?.id ?? null,
      storage_path: path,
      kind,
      mime_type: mime,
      file_size: file.size,
      alt_text: alt?.trim() || null,
      width,
      height,
      duration_ms,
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
  const mime = resolveMimeType(file);
  const kind = kindForMime(mime);
  const { width, height, duration_ms } = await assertPlayable(file, kind, mime);
  const extension = file.name.includes(".") ? file.name.split(".").pop() : "bin";
  const path = `${row.event_id}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, file, { contentType: mime });
  if (uploadError) throw uploadError;

  const { error } = await supabase
    .from("media")
    .update({
      storage_path: path,
      pending_upload: false,
      kind,
      mime_type: mime,
      file_size: file.size,
      width,
      height,
      duration_ms,
    })
    .eq("id", row.id);
  if (error) throw error;
}

/** True when a row's stored content type is missing or generic and needs repair. */
export function needsContentTypeFix(row: MediaRow) {
  if (isPlaceholder(row)) return false;
  return !row.mime_type || row.mime_type === "application/octet-stream";
}

/**
 * Re-uploads the existing file with the correct content type. Throws when the
 * stored object can no longer be fetched, so the UI can ask for a re-upload.
 */
export async function fixContentType(row: MediaRow) {
  if (!row.storage_path) throw new Error("This item has no file yet — upload one instead.");
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(row.storage_path);
  if (error || !data) throw new Error("The original file can't be fetched — please re-upload it.");
  const ext = row.storage_path.includes(".")
    ? row.storage_path.split(".").pop()!.toLowerCase()
    : "";
  const mime = EXT_MIME[ext];
  if (!mime) throw new Error("The file type can't be worked out — please re-upload it.");

  const { error: uploadError } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(row.storage_path, data, { contentType: mime, upsert: true });
  if (uploadError) throw uploadError;

  const { error: updateError } = await supabase
    .from("media")
    .update({ mime_type: mime, kind: kindForMime(mime) })
    .eq("id", row.id);
  if (updateError) throw updateError;
  return mime;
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
      if (senderVoiceColumn) {
        const withVoice = await supabase
          .from("senders")
          .select(`${SENDER_COLUMNS}, voice_preset`)
          .eq("event_id", eventId!)
          .order("name");
        if (!withVoice.error) return (withVoice.data ?? []) as SenderRow[];
        // 42703: undefined column. Keep senders working until the migration runs.
        if (withVoice.error.code !== "42703" && !/voice_preset/.test(withVoice.error.message)) {
          throw withVoice.error;
        }
        senderVoiceColumn = false;
      }
      const { data, error } = await supabase
        .from("senders")
        .select(SENDER_COLUMNS)
        .eq("event_id", eventId!)
        .order("name");
      if (error) throw error;
      return ((data ?? []) as Omit<SenderRow, "voice_preset">[]).map((row) => ({ ...row, voice_preset: null }));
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
