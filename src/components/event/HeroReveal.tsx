import { useEffect, useState } from "react";

import { DispatchBody } from "./DispatchBody";
import { isPlaceholder, useMediaUrls, type MediaRow } from "./media";

/** Renders the single hero item on a dispatch: the still, gif, video or vox clip. */
export function HeroMedia({ item, className = "" }: { item: MediaRow; className?: string }) {
  const urls = useMediaUrls([item.storage_path]);
  const placeholder = isPlaceholder(item);
  const src = !placeholder && item.storage_path ? urls.data?.[item.storage_path] : undefined;

  return (
    <figure className={`overflow-hidden rounded-lg border border-border ${className}`}>
      {placeholder && (
        <div className="dispatch px-3 py-5 text-base text-muted-foreground">
          {item.alt_text ?? item.caption ?? `[${item.kind} to come]`}
        </div>
      )}
      {!placeholder && !src && (
        <div className="flex h-40 items-center justify-center text-base text-muted-foreground">
          Loading transmission…
        </div>
      )}
      {src && (item.kind === "image" || item.kind === "gif") && (
        <img
          src={src}
          alt={item.alt_text ?? item.caption ?? "Dispatch image"}
          loading="lazy"
          className="w-full"
        />
      )}
      {src && item.kind === "video" && (
        <video src={src} controls autoPlay muted playsInline className="w-full" />
      )}
      {src && item.kind === "audio" && <audio src={src} controls className="w-full p-3" />}
      {item.caption && (
        <figcaption className="dispatch border-t border-border px-3 py-2 text-base text-muted-foreground">
          {item.caption}
        </figcaption>
      )}
    </figure>
  );
}

/** Types the dispatch body in, character by character, once the hero has held. */
function Typewriter({ text, className }: { text: string; className?: string | undefined }) {
  const [shown, setShown] = useState("");

  useEffect(() => {
    setShown("");
    let index = 0;
    const step = Math.max(1, Math.round(text.length / 160));
    const timer = setInterval(() => {
      index = Math.min(text.length, index + step);
      setShown(text.slice(0, index));
      if (index >= text.length) clearInterval(timer);
    }, 24);
    return () => clearInterval(timer);
  }, [text]);

  return <DispatchBody text={shown || " "} className={className ?? ""} />;
}

/**
 * Presents a dispatch's hero media and body according to its reveal mode:
 * instant shows both, media_first holds the image then types the body in,
 * media_only never shows the body at all.
 */
export function DispatchReveal({
  hero,
  body,
  revealMode,
  revealDelayMs,
  bodyClassName,
}: {
  hero: MediaRow | null;
  body: string | null;
  revealMode: string;
  revealDelayMs: number;
  bodyClassName?: string | undefined;
}) {
  const staged = Boolean(hero) && revealMode === "media_first";
  const [revealed, setRevealed] = useState(!staged);

  useEffect(() => {
    if (!staged) {
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const timer = setTimeout(() => setRevealed(true), Math.max(0, revealDelayMs));
    return () => clearTimeout(timer);
  }, [staged, revealDelayMs, hero?.id]);

  const hideBody = Boolean(hero) && revealMode === "media_only";

  return (
    <div className="space-y-3">
      {hero && <HeroMedia item={hero} className="mt-3" />}
      {!hideBody &&
        body &&
        (staged ? (
          revealed ? (
            <Typewriter text={body} className={bodyClassName ?? ""} />
          ) : (
            <p className="dispatch text-base text-muted-foreground">▌</p>
          )
        ) : (
          <DispatchBody text={body} className={bodyClassName ?? ""} />
        ))}
    </div>
  );
}
