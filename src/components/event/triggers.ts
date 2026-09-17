/** Outcome triggers that link library presets to match results. */
export const triggerOutcomes = ["any", "attacker_win", "defender_win", "draw"] as const;

export const triggerOutcomeLabels: Record<string, string> = {
  any: "Any outcome",
  attacker_win: "Attacker wins",
  defender_win: "Defender wins",
  draw: "Draw",
};

/** Work out which trigger outcome a finished match represents. */
export function matchOutcomeKey(participants: any[] | undefined | null): string | null {
  const rows = participants ?? [];
  if (rows.length === 0) return null;
  const outcomes = rows.map((row) => String(row.outcome ?? "").toLowerCase());
  if (outcomes.every((outcome) => outcome === "draw")) return "draw";

  const winner = rows.find((row) => String(row.outcome ?? "").toLowerCase() === "win");
  if (!winner) return null;
  const role = String(winner.role ?? "").toLowerCase();
  if (role.includes("defend")) return "defender_win";
  if (role.includes("attack")) return "attacker_win";
  return null;
}

/** Does this preset's trigger fire for the given match? */
export function triggerMatches(
  definition: any,
  match: { id: string; system_id?: string | null },
  outcome: string | null,
) {
  if (!definition.trigger_outcome) return false;
  if (definition.trigger_match_id && definition.trigger_match_id !== match.id) return false;
  if (definition.trigger_system_id && definition.trigger_system_id !== (match.system_id ?? null)) {
    return false;
  }
  if (definition.trigger_outcome === "any") return true;
  return outcome !== null && definition.trigger_outcome === outcome;
}
