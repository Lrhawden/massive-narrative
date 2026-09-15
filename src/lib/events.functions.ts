import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const deleteEventInput = z.object({ eventId: z.string().uuid() });

type DeleteEventResult = {
  event_name?: string;
  storage_paths?: string[];
};

export const deleteEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => deleteEventInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: deleted, error } = await context.supabase.rpc("delete_event", {
      _event_id: data.eventId,
    });
    if (error) throw error;

    const result = (deleted ?? {}) as DeleteEventResult;
    const storagePaths = Array.isArray(result.storage_paths)
      ? result.storage_paths.filter((path): path is string => typeof path === "string")
      : [];

    if (storagePaths.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      for (let index = 0; index < storagePaths.length; index += 100) {
        const { error: storageError } = await supabaseAdmin.storage
          .from("campaign-media")
          .remove(storagePaths.slice(index, index + 100));
        if (storageError) console.error("Event media cleanup failed", storageError);
      }
    }

    return { eventName: result.event_name ?? "Event" };
  });