import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/play")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My Campaign — Grand Narrative" },
      {
        name: "description",
        content: "Your faction, your event turn and every match you are fighting this campaign.",
      },
      { property: "og:title", content: "My Campaign — Grand Narrative" },
      {
        property: "og:description",
        content: "Your faction, your turn and every match you are fighting.",
      },
    ],
  }),
  component: PlayerScreen,
});

const statusLabels: Record<string, string> = {
  pending: "Not played",
  submitted: "Result submitted",
  approved: "Result approved",
  rejected: "Result rejected",
};

function PlayerScreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return null;

      const { data: player, error } = await supabase
        .from("players")
        .select("id, display_name, event_id, factions(name, colour), events(name, current_turn, status)")
        .eq("auth_user_id", userData.user.id)
        .maybeSingle();
      if (error) throw error;
      if (!player) return null;

      const { data: participations, error: matchError } = await supabase
        .from("match_participants")
        .select("id, role, outcome, matches(name, mission, status, game_systems(name))")
        .eq("player_id", player.id);
      if (matchError) throw matchError;

      return { player, participations: participations ?? [] };
    },
  });

  async function leave() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  if (me.isLoading) {
    return <main className="px-5 py-10 text-muted-foreground">Loading your campaign…</main>;
  }

  if (!me.data) {
    return (
      <main className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-2xl text-foreground">No campaign found</h1>
        <p className="mt-3 text-muted-foreground">
          Your code isn't linked to a player. Enter it again from the entrance.
        </p>
        <Button className="mt-6 h-14 w-full text-lg" onClick={leave}>
          Back to the entrance
        </Button>
      </main>
    );
  }

  const { player, participations } = me.data;
  const factionColour = player.factions?.colour ?? "var(--color-accent)";

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-8">
      <header className="panel p-6" style={{ borderTop: `6px solid ${factionColour}` }}>
        <p className="text-gothic text-sm text-muted-foreground">{player.events?.name}</p>
        <h1 className="mt-1 text-3xl text-foreground">{player.display_name}</h1>
        <p className="text-gothic mt-2 text-xl" style={{ color: factionColour }}>
          {player.factions?.name ?? "Unassigned"}
        </p>
        <p className="mt-3 text-lg text-muted-foreground">
          Turn {player.events?.current_turn ?? 0} · {player.events?.status}
        </p>
      </header>

      <section className="mt-8">
        <h2 className="text-2xl text-foreground">My Matches</h2>
        <div className="mt-4 space-y-3">
          {participations.length === 0 && (
            <p className="text-lg text-muted-foreground">
              No matches assigned yet. Your DM will add them.
            </p>
          )}
          {participations.map((entry) => (
            <article key={entry.id} className="panel p-5">
              <p className="text-gothic text-sm text-accent">
                {entry.matches?.game_systems?.name ?? "Game system TBC"}
              </p>
              <h3 className="mt-1 text-xl text-foreground">{entry.matches?.name}</h3>
              {entry.matches?.mission && (
                <p className="mt-1 text-lg text-muted-foreground">
                  Mission: {entry.matches.mission}
                </p>
              )}
              <p className="mt-3 text-lg">
                <span className="text-muted-foreground">Your role: </span>
                <span className="text-foreground capitalize">{entry.role}</span>
              </p>
              <p className="text-lg">
                <span className="text-muted-foreground">Status: </span>
                <span className="text-foreground">
                  {statusLabels[entry.matches?.status ?? "pending"]}
                </span>
              </p>
            </article>
          ))}
        </div>
      </section>

      <Button variant="outline" className="mt-10 h-14 w-full text-lg" onClick={leave}>
        <LogOut className="mr-2 size-5" aria-hidden /> Sign out
      </Button>
    </main>
  );
}
