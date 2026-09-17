/**
 * Shared dispatch lifecycle rules. The database enforces the same logic; these
 * helpers keep the screens agreeing with it without an extra round trip.
 */
export type PostLifecycle = {
  id?: string;
  status?: string | null;
  pinned?: boolean | null;
  fires_on_turn?: number | null;
  expires_on_turn?: number | null;
  visible_from?: string | null;
  expires_at?: string | null;
  archived_at?: string | null;
  deleted_at?: string | null;
  sent_at?: string | null;
};

/** Has the release moment passed? Turn scheduling is handled by the turn engine. */
export function isReleased(post: PostLifecycle, now: Date = new Date()) {
  if (post.status !== "sent") return false;
  if (post.visible_from && new Date(post.visible_from) > now) return false;
  return true;
}

export function isExpired(post: PostLifecycle, currentTurn: number, now: Date = new Date()) {
  if (post.pinned) return false;
  if (post.expires_on_turn != null && currentTurn >= post.expires_on_turn) return true;
  if (post.expires_at && now >= new Date(post.expires_at)) return true;
  return false;
}

export function isCurrent(post: PostLifecycle, currentTurn: number, now: Date = new Date()) {
  if (post.deleted_at) return false;
  if (!isReleased(post, now)) return false;
  if (post.archived_at && !post.pinned) return false;
  return !isExpired(post, currentTurn, now);
}

export function isArchived(post: PostLifecycle, currentTurn: number, now: Date = new Date()) {
  if (post.deleted_at) return false;
  if (!isReleased(post, now)) return false;
  if (post.pinned) return false;
  return Boolean(post.archived_at) || isExpired(post, currentTurn, now);
}

/** ISO string to the value a datetime input expects, in the reader's own timezone. */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function formatWhen(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Plain-language summary of a dispatch's release and expiry. */
export function describeSchedule(options: {
  release: "now" | "turn" | "time";
  releaseTurn?: number | null;
  releaseAt?: string | null;
  expiry: "never" | "turn" | "time";
  expiryTurn?: number | null;
  expiryAt?: string | null;
  pinned?: boolean;
}) {
  const release =
    options.release === "now"
      ? "Releases straight away"
      : options.release === "turn"
        ? `Releases when turn ${options.releaseTurn ?? "?"} begins`
        : options.releaseAt
          ? `Releases ${formatWhen(options.releaseAt)}`
          : "Releases at a time you have not set yet";

  if (options.pinned) return `${release}, pinned so it never expires.`;

  const expiry =
    options.expiry === "never"
      ? "never expires"
      : options.expiry === "turn"
        ? `expires when turn ${options.expiryTurn ?? "?"} begins`
        : options.expiryAt
          ? `expires ${formatWhen(options.expiryAt)}`
          : "expires at a time you have not set yet";

  return `${release}, ${expiry}.`;
}

/** Evenly spaced release times between two moments, inclusive of both ends. */
export function dripTimes(startIso: string, endIso: string, count: number) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (count <= 0 || Number.isNaN(start) || Number.isNaN(end)) return [];
  if (count === 1) return [new Date(start).toISOString()];
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_, i) => new Date(start + step * i).toISOString());
}
