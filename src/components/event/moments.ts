import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { uploadMedia, type MediaRow } from "./media";

export const momentTags = [
  "heroic",
  "disaster",
  "carnage",
  "objective",
  "painting",
  "table",
  "other",
] as const;

export type MomentTag = (typeof momentTags)[number];

export const momentTagLabels: Record<MomentTag, string> = {
  heroic: "Heroic",
  disaster: "Disaster",
  carnage: "Carnage",
  objective: "Objective",
  painting: "Painting",
  table: "Table",
  other: "Other",
};

export type MomentRow = {
  id: string;
  event_id: string;
  media_id: string;
  caption: string | null;
  tag: string | null;
  turn: number;
  faction_id: string | null;
  player_id: string | null;
  pinned: boolean;
  hidden: boolean;
  created_at: string;
  media?: MediaRow | null;
};

export type MomentDraft = {
  caption: string | null;
  tag: MomentTag | null;
  turn: number;
  faction_id: string | null;
  player_id: string | null;
};

/* ------------------------------------------------------------ compression */

const MAX_EDGE = 1600;
const TARGET_BYTES = 400 * 1024;

function loadBitmap(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo couldn't be read — try taking it again."));
    };
    img.src = url;
  });
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Shrinks a phone photo before it leaves the device: 1600px long edge, JPEG 82,
 * stepping the quality down until it is comfortably under 400KB.
 */
export async function compressPhoto(file: File): Promise<File> {
  const img = await loadBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process the photo.");
  context.drawImage(img, 0, 0, canvas.width, canvas.height);

  let quality = 0.82;
  let blob = await toBlob(canvas, quality);
  while (blob && blob.size > TARGET_BYTES && quality > 0.4) {
    quality -= 0.1;
    blob = await toBlob(canvas, quality);
  }
  if (!blob) throw new Error("The photo couldn't be prepared — try again.");
  return new File([blob], `moment-${Date.now()}.jpg`, { type: "image/jpeg" });
}

/* ------------------------------------------------------------- publishing */

export async function publishMoment(eventId: string, photo: File, draft: MomentDraft) {
  const media = await uploadMedia(eventId, photo, draft.caption ?? undefined);
  const { error } = await supabase.from("moments").insert({
    event_id: eventId,
    media_id: media.id,
    caption: draft.caption,
    tag: draft.tag,
    turn: draft.turn,
    faction_id: draft.faction_id,
    player_id: draft.player_id,
  });
  if (error) throw error;
}

/* --------------------------------------------------------- offline queue */

const DB_NAME = "massive-narrative-moments";
const STORE = "queue";

type QueuedMoment = {
  id: string;
  eventId: string;
  blob: Blob;
  name: string;
  draft: MomentDraft;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local storage unavailable"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest) {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = run(tx.objectStore(STORE));
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error ?? new Error("Local storage failed"));
    tx.oncomplete = () => db.close();
  });
}

export const QUEUE_EVENT = "moments-queue-changed";

function announce() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_EVENT));
}

export async function queuePhoto(eventId: string, photo: File, draft: MomentDraft) {
  await withStore("readwrite", (store) =>
    store.put({
      id: crypto.randomUUID(),
      eventId,
      blob: photo,
      name: photo.name,
      draft,
    } satisfies QueuedMoment),
  );
  announce();
}

export async function queuedCount(eventId: string) {
  const rows = await withStore<QueuedMoment[]>("readonly", (store) => store.getAll());
  return rows.filter((row) => row.eventId === eventId).length;
}

/** Tries every queued photo once; anything that still fails stays queued. */
export async function flushQueue(eventId: string) {
  const rows = await withStore<QueuedMoment[]>("readonly", (store) => store.getAll());
  let sent = 0;
  for (const row of rows.filter((entry) => entry.eventId === eventId)) {
    try {
      const file = new File([row.blob], row.name, { type: row.blob.type || "image/jpeg" });
      await publishMoment(row.eventId, file, row.draft);
      await withStore("readwrite", (store) => store.delete(row.id));
      sent += 1;
    } catch {
      break;
    }
  }
  if (sent > 0) announce();
  return sent;
}

/** Pending count plus automatic retries when the connection comes back. */
export function useMomentQueue(eventId: string | undefined, onSent?: (count: number) => void) {
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!eventId || typeof window === "undefined") return;
    let alive = true;

    const refresh = () => {
      void queuedCount(eventId)
        .then((count) => alive && setPending(count))
        .catch(() => {});
    };

    const attempt = () => {
      void flushQueue(eventId)
        .then((sent) => {
          if (sent > 0) onSent?.(sent);
          refresh();
        })
        .catch(() => refresh());
    };

    refresh();
    if (navigator.onLine) attempt();
    window.addEventListener("online", attempt);
    window.addEventListener(QUEUE_EVENT, refresh);
    const timer = window.setInterval(attempt, 30000);
    return () => {
      alive = false;
      window.removeEventListener("online", attempt);
      window.removeEventListener(QUEUE_EVENT, refresh);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  return pending;
}

/* -------------------------------------------------------------- querying */

export function useEventMoments(eventId: string | undefined) {
  return useQuery({
    queryKey: ["moments", eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moments")
        .select("*, media(*)")
        .eq("event_id", eventId!)
        .order("turn", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as MomentRow[];
    },
  });
}

/** Groups moments by turn, newest turn first, pinned first within a turn. */
export function groupMomentsByTurn(rows: MomentRow[]) {
  const turns = [...new Set(rows.map((row) => row.turn))].sort((a, b) => b - a);
  return turns.map((turn) => ({
    turn,
    rows: rows
      .filter((row) => row.turn === turn)
      .sort((a, b) =>
        a.pinned === b.pinned ? b.created_at.localeCompare(a.created_at) : a.pinned ? -1 : 1,
      ),
  }));
}
