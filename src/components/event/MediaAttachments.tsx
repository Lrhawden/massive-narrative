import { isPlaceholder, useMediaUrls, type MediaRow } from "./media";

/** Renders a dispatch's ordered attachments: stills, gifs, video and vox audio. */
export function MediaAttachments({ items }: { items: MediaRow[] }) {
  const urls = useMediaUrls(items.map((item) => item.storage_path));
  if (items.length === 0) return null;

  return (
    <div className="mt-4 space-y-3">
      {items.map((item) => {
        const src = item.storage_path ? urls.data?.[item.storage_path] : undefined;
        const placeholder = isPlaceholder(item);
        return (
          <figure key={item.id} className="overflow-hidden rounded-lg border border-border">
            {placeholder && (
              <div className="dispatch px-3 py-4 text-base text-muted-foreground">
                {item.alt_text ?? item.caption ?? `[${item.kind} to come]`}
              </div>
            )}
            {!placeholder && !src && (
              <div className="flex h-32 items-center justify-center text-base text-muted-foreground">
                Loading attachment…
              </div>
            )}
            {!placeholder && src && (item.kind === "image" || item.kind === "gif") && (
              <img
                src={src}
                alt={item.alt_text ?? item.caption ?? "Dispatch attachment"}
                loading="lazy"
                className="w-full"
              />
            )}
            {!placeholder && src && item.kind === "video" && (
              <video src={src} controls playsInline className="w-full" />
            )}
            {!placeholder && src && item.kind === "audio" && (
              <audio src={src} controls className="w-full p-3" />
            )}
            {item.caption && (
              <figcaption className="dispatch border-t border-border px-3 py-2 text-base text-muted-foreground">
                {item.caption}
              </figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}
