import { useMemo } from "react";

import { useMediaUrls } from "./media";
import { groupMomentsByTurn, momentTagLabels, useEventMoments, type MomentTag } from "./moments";

/** Read-only photo wall for players: every visible shot, newest turn first. */
export function PlayerGallery({ eventId }: { eventId: string | undefined }) {
  const moments = useEventMoments(eventId);
  const rows = moments.data ?? [];
  const groups = useMemo(() => groupMomentsByTurn(rows), [rows]);
  const urls = useMediaUrls(rows.map((row) => row.media?.storage_path ?? null));

  if (rows.length === 0) return null;

  return (
    <section className="panel mt-6 p-5">
      <h2 className="text-xl text-foreground">Gallery</h2>
      <p className="mt-2 text-base text-muted-foreground">
        {rows.length} {rows.length === 1 ? "photo" : "photos"} from the table.
      </p>

      {groups.map((group) => (
        <div key={group.turn} className="mt-5">
          <h3 className="text-gothic text-lg tracking-widest text-muted-foreground">
            Turn {group.turn}
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {group.rows.map((row) => {
              const src = row.media?.storage_path ? urls.data?.[row.media.storage_path] : undefined;
              return (
                <figure key={row.id} className="overflow-hidden rounded-lg border border-border">
                  {src ? (
                    <img
                      src={src}
                      alt={row.caption ?? row.media?.alt_text ?? "Campaign photo"}
                      loading="lazy"
                      className="w-full"
                    />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-base text-muted-foreground">
                      Loading photo…
                    </div>
                  )}
                  {(row.caption || row.tag) && (
                    <figcaption className="dispatch border-t border-border px-3 py-2 text-base text-muted-foreground">
                      {row.tag && (
                        <span className="text-gothic mr-2 text-sm tracking-widest text-accent">
                          {momentTagLabels[row.tag as MomentTag] ?? row.tag}
                        </span>
                      )}
                      {row.caption}
                    </figcaption>
                  )}
                </figure>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
