import type { MediaRow } from "./media";

export const MEDIA_LINK_SECONDS = 60 * 60;

export function mediaDownloadFilename(row: MediaRow) {
  const storedName = row.storage_path?.split("/").pop() ?? "";
  const dot = storedName.lastIndexOf(".");
  const extension = dot > 0 ? storedName.slice(dot).replace(/[^a-zA-Z0-9.]/g, "") : "";
  const base = (row.ref ?? row.id).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim();
  return `${base || row.id}${extension}`;
}

export function downloadableMedia(rows: MediaRow[], selected?: ReadonlySet<string>) {
  return rows.filter((row) => !row.pending_upload && Boolean(row.storage_path) && (!selected || selected.has(row.id)));
}

export function needsBulkDownloadWarning(count: number) {
  return count > 20;
}