import { supabase } from "@/integrations/supabase/client";
import { MEDIA_BUCKET, type MediaRow } from "./media";
import { MEDIA_LINK_SECONDS, mediaDownloadFilename } from "./mediaDownloadRules";

export async function createMediaDownloadLink(row: MediaRow) {
  if (!row.storage_path || row.pending_upload) throw new Error("This media item has no file yet.");
  const filename = mediaDownloadFilename(row);
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET)
    .createSignedUrl(row.storage_path, MEDIA_LINK_SECONDS, { download: filename });
  if (error) throw error;
  return { url: data.signedUrl, filename };
}

/** Content-Disposition on the signed URL handles cross-origin file downloads. */
export function startMediaDownload(link: { url: string; filename: string }) {
  const anchor = document.createElement("a");
  anchor.href = link.url;
  anchor.download = link.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}