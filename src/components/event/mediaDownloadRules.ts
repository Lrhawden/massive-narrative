import type { MediaRow } from "./media";

export const MEDIA_LINK_SECONDS = 60 * 60;

export function mediaDownloadFilename(row: MediaRow) {
  const storedName = row.storage_path?.split("/").pop() ?? "";
  const dot = storedName.lastIndexOf(".");
  const extension = dot > 0 ? storedName.slice(dot).replace(/[^a-zA-Z0-9.]/g, "") : "";
  return `${mediaDownloadBase(row)}${extension}`;
}

/** The filename a download gets, without its extension: the ref made filesystem-safe. */
export function mediaDownloadBase(row: Pick<MediaRow, "id" | "ref">) {
  const base = (row.ref ?? row.id).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim();
  return base || row.id;
}

/** Strips the extension and any " (1)" a browser adds to a repeated download. */
export function placeholderKeyForFilename(filename: string) {
  const dot = filename.lastIndexOf(".");
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  return stem
    .replace(/\s*\(\d+\)$/, "")
    .trim()
    .toLowerCase();
}

/**
 * Pairs files with the placeholders they were downloaded from, by filename.
 * Each placeholder takes at most one file; the rest come back as unmatched.
 */
export function matchFilesToPlaceholders<T extends { name: string }>(
  placeholders: Pick<MediaRow, "id" | "ref">[],
  files: T[],
) {
  const open = new Map(placeholders.map((row) => [mediaDownloadBase(row).toLowerCase(), row.id]));
  const matches: { mediaId: string; file: T }[] = [];
  const unmatched: T[] = [];
  for (const file of files) {
    const key = placeholderKeyForFilename(file.name);
    const mediaId = open.get(key);
    if (mediaId) {
      open.delete(key);
      matches.push({ mediaId, file });
    } else {
      unmatched.push(file);
    }
  }
  return { matches, unmatched };
}

export function downloadableMedia(rows: MediaRow[], selected?: ReadonlySet<string>) {
  return rows.filter((row) => !row.pending_upload && Boolean(row.storage_path) && (!selected || selected.has(row.id)));
}

export function needsBulkDownloadWarning(count: number) {
  return count > 20;
}