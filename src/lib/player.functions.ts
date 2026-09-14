import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const codeSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6}$/, "Codes are 6 letters and numbers"),
});

/** Checks a code exists before we create an anonymous session for it. */
export const checkLoginCode = createServerFn({ method: "POST" })
  .inputValidator((data) => codeSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: player, error } = await supabaseAdmin
      .from("players")
      .select("id")
      .eq("login_code", data.code)
      .maybeSingle();

    if (error) throw new Error("Could not check that code right now.");
    return { valid: Boolean(player) };
  });

/** Binds the signed-in anonymous user to the player row for this code. */
export const claimPlayerCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => codeSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: player, error } = await supabaseAdmin
      .from("players")
      .select("id, auth_user_id")
      .eq("login_code", data.code)
      .maybeSingle();

    if (error) throw new Error("Could not check that code right now.");
    if (!player) return { ok: false as const, reason: "invalid" as const };

    const { error: updateError } = await supabaseAdmin
      .from("players")
      .update({ auth_user_id: context.userId, last_seen: new Date().toISOString() })
      .eq("id", player.id);

    if (updateError) throw new Error("Could not sign you in right now.");

    return { ok: true as const, playerId: player.id };
  });
