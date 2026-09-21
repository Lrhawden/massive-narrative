import { createServerFn } from "@tanstack/react-start";
import { getSignedDisplayFeed } from "./display-feed.server";
export type {
  DisplayFeed,
  DisplayItem,
  DisplayMedia,
  DisplayOutcome,
  DisplaySender,
  DisplayTracker,
  RevealItem,
} from "./display-feed.types";
import type { DisplayFeed } from "./display-feed.types";

/**
 * Public, session-free feed for the big-screen display. The database function
 * decides what may leave the campaign; this only turns private storage paths
 * into signed URLs so the screen needs no login.
 */
export const getDisplayFeed = createServerFn({ method: "GET" })
  .inputValidator((input: { token: string }) => input)
  .handler(async ({ data }): Promise<DisplayFeed> => {
    return getSignedDisplayFeed(data.token);
  });
