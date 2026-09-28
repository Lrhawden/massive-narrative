import { useState } from "react";

import { isPlaceholder, useMediaUrls, type MediaRow } from "./media";

/** Falls back to alt text rather than leaving a black box when playback fails. */
export function MediaPlayer({
  item,
  src,
  className = "",
}: {
  item: MediaRow;
  src: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const fail = () => {
    console.warn(`Media playback failed for media id ${item.id}`);
    setFailed(true);
  };

  if (failed) {
    return (
      <div className={`dispatch flex items-center justify-center px-3 py-4 text-center text-base text-muted-foreground ${className}`}>
        {item.alt_text ?? item.caption ?? `[${item.kind} unavailable]`}
      </div>
    );
  }

  if (item.kind === "audio") {
    return <audio src={src} controls className={`w-full p-3 ${className}`} onError={fail} />;
  }

  return (
    <video
      src={src}
      controls
      playsInline
      preload="metadata"
      className={`w-full ${className}`}
      onError={fail}
      ref={(node) => {
        if (!node) return;
        node.muted = node.autoplay ? true : node.muted;
      }}
    />
  );
}

/** Renders a dispatch's ordered attachments: stills, gifs, video and vox audio. */
export function MediaAttachments({
  items,
  frameClassName = "",
  mediaClassName = "",
  flush = false,
}: {
  items: MediaRow[];
  frameClassName?: string;
  mediaClassName?: string;
  flush?: boolean;
}) {
  const urls = useMediaUrls(items.map((item) => item.storage_path));
  if (items.length === 0) return null;

  return (
    <div className={`${flush ? "" : "mt-4"} space-y-3`}>
      {items.map((item) => {
        const src = item.storage_path ? urls.data?.[item.storage_path] : undefined;
        const placeholder = isPlaceholder(item);
        return (
          <figure
            key={item.id}
            className={`overflow-hidden rounded-lg border border-border ${frameClassName}`}
          >
            {placeholder && (
              <div className="dispatch flex h-full items-center justify-center px-3 py-4 text-center text-base text-muted-foreground">
                {item.alt_text ?? item.caption ?? `[${item.kind} to come]`}
              </div>
            )}
            {!placeholder && !src && (
              <div className="flex h-full min-h-32 items-center justify-center text-base text-muted-foreground">
                Loading attachment…
              </div>
            )}
            {!placeholder && src && (item.kind === "image" || item.kind === "gif") && (
              <img
                src={src}
                alt={item.alt_text ?? item.caption ?? "Dispatch attachment"}
                loading="lazy"
                className={`h-full w-full ${mediaClassName}`}
              />
            )}
            {!placeholder && src && (item.kind === "video" || item.kind === "audio") && (
              <MediaPlayer item={item} src={src} className={`h-full ${mediaClassName}`} />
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
