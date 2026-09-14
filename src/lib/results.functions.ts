import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type OutcomeInput = { participantId: string; outcome: string };

const allowedOutcomes = new Set(["win", "loss", "draw"]);

async function myPlayerId(supabase: any) {
  const { data } = await supabase.from("players").select("id").limit(1);
  return (data?.[0]?.id as string | undefined) ?? null;
}

/** Match detail (including other participants' names) for a player who is in it. */
export const getMatchForSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: mine, error: mineError } = await supabase
      .from("match_participants")
      .select("id")
      .eq("match_id", data.matchId);
    if (mineError) throw mineError;
    if (!mine || mine.length === 0) throw new Error("You are not in this match.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error } = await supabaseAdmin
      .from("matches")
      .select(
        "id, name, mission, status, game_systems(name), match_participants(id, role, outcome, player_id, players(display_name))",
      )
      .eq("id", data.matchId)
      .single();
    if (error) throw error;

    const { data: result } = await supabaseAdmin
      .from("results")
      .select("id, notes, status, reject_reason, created_at")
      .eq("match_id", data.matchId)
      .order("created_at", { ascending: false })
      .limit(1);

    return { match, result: result?.[0] ?? null };
  });

/** Player submits the result of a match they played: outcomes + narrative notes. */
export const submitResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string; notes: string; outcomes: OutcomeInput[] }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const playerId = await myPlayerId(supabase);
    if (!playerId) throw new Error("No player profile for this session.");

    const { data: mine, error: mineError } = await supabase
      .from("match_participants")
      .select("id")
      .eq("match_id", data.matchId);
    if (mineError) throw mineError;
    if (!mine || mine.length === 0) throw new Error("You are not in this match.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: match, error: matchError } = await supabaseAdmin
      .from("matches")
      .select("id, status")
      .eq("id", data.matchId)
      .single();
    if (matchError) throw matchError;
    if (match.status === "submitted" || match.status === "approved") {
      throw new Error("This result has already been submitted.");
    }

    const validIds = new Set(mine.map((row: { id: string }) => row.id));
    for (const entry of data.outcomes) {
      if (!validIds.has(entry.participantId) && entry.participantId) {
        // participant ids come from the same match; re-check against the match itself
        const { data: check } = await supabaseAdmin
          .from("match_participants")
          .select("id")
          .eq("id", entry.participantId)
          .eq("match_id", data.matchId)
          .maybeSingle();
        if (!check) throw new Error("Unknown participant.");
      }
      if (!allowedOutcomes.has(entry.outcome)) throw new Error("Invalid outcome.");

      const { error } = await supabaseAdmin
        .from("match_participants")
        .update({ outcome: entry.outcome })
        .eq("id", entry.participantId)
        .eq("match_id", data.matchId);
      if (error) throw error;
    }

    const { error: insertError } = await supabaseAdmin.from("results").insert({
      match_id: data.matchId,
      submitted_by: playerId,
      notes: data.notes.trim() || null,
      status: "pending",
    });
    if (insertError) throw insertError;

    const { error: statusError } = await supabaseAdmin
      .from("matches")
      .update({ status: "submitted" })
      .eq("id", data.matchId);
    if (statusError) throw statusError;

    return { ok: true };
  });
