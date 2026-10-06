import { Fragment } from "react";

import {
  autoCheckProblems,
  describeAutoCheck,
  type AutoCheck,
  type TrackerMeta,
} from "./victory";

function brokenStateKeys(check: AutoCheck, trackers: TrackerMeta[]): string[] {
  if (check.type !== "tracker_state_count" || !Array.isArray(check.states)) return [];
  const tracker = trackers.find((row) => row.name === check.tracker);
  if (!tracker) return [...new Set(check.states)];
  return [...new Set(check.states.filter((key) => !tracker.stateKeys.includes(key)))];
}

/**
 * Inline summary of an auto-check. State keys that can never match render in
 * the destructive colour, and any "can never fire" problem is spelled out
 * underneath — a broken check must never read as healthy.
 */
export function AutoCheckNote({
  check,
  trackers,
}: {
  check: unknown;
  trackers: TrackerMeta[];
}) {
  if (!check || typeof check !== "object") return null;
  const typed = check as AutoCheck;

  if (typed.type !== "tracker_state_count" && typed.type !== "points_lead") {
    return (
      <span className="block text-destructive">
        Unknown auto-check shape — it can never fire.
      </span>
    );
  }

  const broken = typed.type === "tracker_state_count" ? brokenStateKeys(typed, trackers) : [];
  const problems = autoCheckProblems(typed, trackers);

  return (
    <>
      {typed.type === "tracker_state_count" ? (
        <span>
          {typed.tracker}: {typed.op} {typed.count} in{" "}
          {(Array.isArray(typed.states) ? typed.states : []).map((key, index) => (
            <Fragment key={`${key}-${index}`}>
              {index > 0 && ", "}
              <span className={broken.includes(key) ? "text-destructive" : undefined}>
                {key}
              </span>
            </Fragment>
          ))}
        </span>
      ) : (
        <span>{describeAutoCheck(typed)}</span>
      )}
      {problems.map((problem) => (
        <span key={problem} className="block text-destructive">
          {problem}
        </span>
      ))}
    </>
  );
}
