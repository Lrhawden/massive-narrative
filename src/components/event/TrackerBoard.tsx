import { stateInfo, type TrackerItemView, type TrackerView } from "./trackers";

/**
 * Current state of the board, shared by the player app and the staff screens.
 * Renders nothing at all when there is nothing to show, so an event without
 * trackers looks exactly as it did before they existed.
 */
export function TrackerBoard({
  trackers,
  onItemAction,
  onCounterAction,
  actionLabel = "Ask the DM",
}: {
  trackers: TrackerView[] | undefined;
  onItemAction?: (tracker: TrackerView, item: TrackerItemView) => void;
  onCounterAction?: (tracker: TrackerView) => void;
  actionLabel?: string;
}) {
  if (!trackers || trackers.length === 0) return null;

  return (
    <div className="space-y-6">
      {trackers.map((tracker) => (
        <div key={tracker.id} className="panel p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="text-xl text-foreground">{tracker.name}</h3>
            {onCounterAction && tracker.kind === "counter" && (
              <button
                type="button"
                className="text-gothic text-sm text-accent underline-offset-4 hover:underline"
                onClick={() => onCounterAction(tracker)}
              >
                {actionLabel}
              </button>
            )}
          </div>

          {tracker.kind === "counter" ? (
            <CounterRows tracker={tracker} />
          ) : (
            <ItemTiles tracker={tracker} {...(onItemAction ? { onItemAction } : {})} />
          )}
        </div>
      ))}
    </div>
  );
}

function CounterRows({ tracker }: { tracker: TrackerView }) {
  const rows =
    tracker.scope === "global"
      ? [
          {
            faction_id: "global",
            faction: "Campaign",
            colour: "#C89B4A",
            value: tracker.global_value ?? 0,
          },
        ]
      : tracker.values;
  const ceiling = Math.max(
    tracker.target ?? 0,
    ...rows.map((row) => row.value),
    1,
  );

  return (
    <ul className="mt-4 space-y-3">
      {rows.map((row) => (
        <li key={row.faction_id}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-lg text-foreground">{row.faction}</span>
            <span className="text-gothic text-xl text-accent">
              {row.value}
              {tracker.target != null && ` / ${tracker.target}`}
            </span>
          </div>
          <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.round((row.value / ceiling) * 100))}%`,
                backgroundColor: row.colour,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ItemTiles({
  tracker,
  onItemAction,
}: {
  tracker: TrackerView;
  onItemAction?: (tracker: TrackerView, item: TrackerItemView) => void;
}) {
  if (tracker.items.length === 0) {
    return <p className="mt-3 text-base text-muted-foreground">Nothing on the board yet.</p>;
  }

  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {tracker.items.map((item) => {
        const state = stateInfo(tracker, item.state);
        const tappable = Boolean(onItemAction) && !item.hidden;
        const body = (
          <>
            <span className="text-lg text-foreground">
              {item.hidden ? "Unknown" : item.label}
            </span>
            {!item.hidden && state && (
              <span className="text-gothic mt-1 block text-sm text-muted-foreground">
                {state.label}
              </span>
            )}
            {!item.hidden && item.held_by_name && (
              <span className="mt-1 block text-sm text-muted-foreground">
                {item.held_by_name}
              </span>
            )}
          </>
        );
        return (
          <li key={item.id}>
            {tappable ? (
              <button
                type="button"
                className="w-full rounded-lg border-l-4 border border-border bg-card p-4 text-left"
                style={{ borderLeftColor: state?.colour ?? "#4A4A4A" }}
                onClick={() => onItemAction?.(tracker, item)}
              >
                {body}
              </button>
            ) : (
              <div
                className="rounded-lg border-l-4 border border-border bg-card p-4"
                style={{
                  borderLeftColor: item.hidden ? "#2A2A2A" : (state?.colour ?? "#4A4A4A"),
                  opacity: item.hidden ? 0.6 : 1,
                }}
              >
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
