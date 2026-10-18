import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/events/$eventId/print")({
  head: () => ({ meta: [
    { title: "Player Code Slips — Massive Narrative" },
    { name: "description", content: "Print campaign entry slips for your players." },
    { property: "og:title", content: "Player Code Slips — Massive Narrative" },
    { property: "og:description", content: "Print campaign entry slips for your players." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: PrintSlips,
});

function PrintSlips() {
  const { eventId } = Route.useParams();

  const query = useQuery({
    queryKey: ["print-slips", eventId],
    queryFn: async () => {
      const [{ data: event, error: eventError }, { data: players, error: playersError }] =
        await Promise.all([
          supabase.from("events").select("name").eq("id", eventId).single(),
          supabase
            .from("players")
            .select("id, display_name, login_code, factions(name, colour)")
            .eq("event_id", eventId)
            .order("display_name"),
        ]);
      if (eventError) throw eventError;
      if (playersError) throw playersError;
      return { event, players };
    },
  });

  const ready = Boolean(query.data);
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, [ready]);

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-8 print:px-0">
      <div className="no-print mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl text-foreground">Code slips</h1>
        <Button size="lg" className="h-12" onClick={() => window.print()}>
          Print
        </Button>
      </div>

      {query.isLoading && <p className="text-muted-foreground">Preparing slips…</p>}

      <h2 className="mb-4 text-xl text-foreground print:text-black">{query.data?.event?.name}</h2>

      <div className="grid gap-4 sm:grid-cols-2">
        {query.data?.players?.map((player) => (
          <div
            key={player.id}
            className="rounded-lg border-2 border-border p-5 print:border-black"
            style={{ borderLeftWidth: 10, borderLeftColor: player.factions?.colour ?? undefined }}
          >
            <p className="text-gothic text-lg text-foreground print:text-black">
              {player.display_name}
            </p>
            <p className="text-base text-muted-foreground print:text-black">
              {player.factions?.name ?? "No faction"}
            </p>
            <p className="code-slab mt-3 text-3xl text-foreground print:text-black">
              {player.login_code}
            </p>
            <p className="mt-2 text-sm text-muted-foreground print:text-black">
              Enter this code on the campaign site to see your matches.
            </p>
          </div>
        ))}
      </div>
    </main>
  );
}
