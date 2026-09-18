import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { useEventMedia } from "./media";
import { RuleCard } from "./RuleCard";
import {
  groupByCategory,
  ruleCategoryLabels,
  ruleMatches,
  usePlayerRules,
  type RuleEntry,
} from "./rules";

/** Read-only rules reference. Renders nothing when the event has no visible rules. */
export function PlayerRules({ eventId }: { eventId: string | undefined }) {
  const rules = usePlayerRules(eventId);
  const media = useEventMedia(eventId);
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const all = rules.data ?? [];
  if (all.length === 0) return null;

  const visible = all.filter((entry) => ruleMatches(entry, query));
  const pinned = visible.filter((entry) => entry.pinned);
  const groups = groupByCategory(visible.filter((entry) => !entry.pinned));

  const mediaFor = (entry: RuleEntry) =>
    entry.media_id ? (media.data ?? []).find((row) => row.id === entry.media_id) : undefined;

  return (
    <section className="mt-10">
      <h2 className="text-gothic text-2xl text-accent">Rules</h2>

      <div className="relative mt-3">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          className="h-13 pl-11 text-lg"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the rules"
          aria-label="Search the rules"
        />
      </div>

      {visible.length === 0 && (
        <p className="mt-4 text-lg text-muted-foreground">Nothing matches that.</p>
      )}

      {pinned.length > 0 && (
        <div className="mt-5">
          <p className="text-gothic text-sm text-accent">Important</p>
          <div className="mt-2 space-y-3">
            {pinned.map((entry) => (
              <RuleCard key={entry.id} entry={entry} media={mediaFor(entry)} />
            ))}
          </div>
        </div>
      )}

      {groups.map((group) => {
        const open = !closed[group.category];
        return (
          <div key={group.category} className="mt-5">
            <button
              type="button"
              className="flex w-full items-center gap-2 text-left"
              aria-expanded={open}
              onClick={() =>
                setClosed((value) => ({ ...value, [group.category]: !!value[group.category] === false }))
              }
            >
              <span className="text-gothic flex-1 text-lg text-foreground">
                {ruleCategoryLabels[group.category] ?? group.category}{" "}
                <span className="text-muted-foreground">({group.entries.length})</span>
              </span>
              <ChevronDown
                className={`size-5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
                aria-hidden
              />
            </button>
            {open && (
              <div className="mt-2 space-y-3">
                {group.entries.map((entry) => (
                  <RuleCard key={entry.id} entry={entry} media={mediaFor(entry)} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
