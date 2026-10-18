import type { MediaRow } from "./media";

const pending = (row: MediaRow) => Boolean(row.pending_upload) || !row.storage_path;

export function mediaLabel(row: MediaRow) {
  return row.ref ?? row.caption ?? row.alt_text ?? "(unnamed)";
}

export function mediaChoiceGroups(rows: MediaRow[], search: string) {
  const query = search.trim().toLowerCase();
  const matches = rows.filter((row) =>
    [row.ref, row.caption, row.alt_text].some((value) => value?.toLowerCase().includes(query)) || !query,
  );
  const kinds = ["video", "image", "audio", ...new Set(rows.map((row) => row.kind).filter((kind) => !["video", "image", "gif", "audio"].includes(kind)))];
  return kinds.map((kind) => ({
    kind,
    items: matches
      .filter((row) => (row.kind === "gif" ? "image" : row.kind) === kind)
      .sort((a, b) => Number(pending(b)) - Number(pending(a)) || mediaLabel(a).localeCompare(mediaLabel(b))),
  })).filter((group) => group.items.length > 0);
}