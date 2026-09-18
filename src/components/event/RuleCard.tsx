import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { DispatchBody } from "./DispatchBody";
import { HeroMedia } from "./HeroReveal";
import { useEventMedia, type MediaRow } from "./media";
import { ruleCategoryLabels, statPairs, type RuleEntry } from "./rules";

function StatBlock({ pairs }: { pairs: { label: string; value: string }[] }) {
  if (pairs.length === 0) return null;
  return (
    <dl className="mt-4 flex flex-wrap gap-2">
      {pairs.map((pair, index) => (
        <div
          key={index}
          className="min-w-16 rounded-md border border-border bg-card px-3 py-2 text-center"
        >
          <dt className="text-gothic text-sm text-accent">{pair.label}</dt>
          <dd className="text-lg text-foreground">{pair.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One rule exactly as a player sees it: collapsed to title and summary until tapped. */
export function RuleCard({
  entry,
  media,
  defaultOpen = false,
}: {
  entry: RuleEntry;
  media?: MediaRow | undefined;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pairs = statPairs(entry.stat_block);

  return (
    <article className="panel overflow-hidden">
      <button
        type="button"
        className="flex w-full items-start gap-3 p-4 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="flex-1">
          <span className="text-gothic block text-sm text-accent">
            {ruleCategoryLabels[entry.category] ?? entry.category}
          </span>
          <span className="mt-1 block text-xl text-foreground">{entry.title}</span>
          {entry.summary && (
            <span className="mt-1 block text-base text-muted-foreground">{entry.summary}</span>
          )}
        </span>
        <ChevronDown
          className={`mt-1 size-6 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open && (
        <div className="border-t border-border p-4">
          {media && <HeroMedia item={media} className="mb-4" />}
          <DispatchBody text={entry.body} className="text-lg" />
          <StatBlock pairs={pairs} />
        </div>
      )}
    </article>
  );
}

/** Convenience wrapper that looks the image up from the event's media library. */
export function RuleCardWithMedia({
  entry,
  eventId,
  defaultOpen = false,
}: {
  entry: RuleEntry;
  eventId: string;
  defaultOpen?: boolean;
}) {
  const media = useEventMedia(eventId);
  const item = entry.media_id
    ? (media.data ?? []).find((row) => row.id === entry.media_id)
    : undefined;
  return <RuleCard entry={entry} media={item} defaultOpen={defaultOpen} />;
}
