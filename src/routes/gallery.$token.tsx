import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import type { DisplayFeed } from "@/lib/display-feed.types";

async function fetchDisplayFeed(token: string): Promise<DisplayFeed> {
  const response = await fetch("/api/public/display-feed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Gallery unavailable");
  return (await response.json()) as DisplayFeed;
}

export const Route = createFileRoute("/gallery/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Campaign Gallery — Massive Narrative" },
      {
        name: "description",
        content: "Every photo from the campaign weekend, grouped by turn, with the final scores.",
      },
      { property: "og:title", content: "Campaign Gallery — Massive Narrative" },
      {
        property: "og:description",
        content: "Photos from the table, turn by turn, with the closing standings.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GalleryScreen,
});

function GalleryScreen() {
  const { token } = Route.useParams();

  const feed = useQuery({
    queryKey: ["gallery", token],
    queryFn: () => fetchDisplayFeed(token),
    refetchInterval: 5 * 60 * 1000,
  });

  if (feed.isPending) {
    return <p className="p-8 text-lg text-muted-foreground">Loading the gallery…</p>;
  }

  const data = feed.data;
  if (!data) {
    return <p className="p-8 text-lg text-muted-foreground">This gallery link isn't active.</p>;
  }

  const moments = data.timeline.filter((item) => item.kind === "moment" && item.hero?.url);
  const turns = [...new Set(moments.map((moment) => moment.turn ?? 0))].sort((a, b) => b - a);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-gothic text-4xl tracking-wide text-foreground">{data.event.name}</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        {moments.length} {moments.length === 1 ? "photo" : "photos"} · turn {data.event.current_turn}
      </p>

      <ul className="mt-4 flex flex-wrap gap-4">
        {data.factions.map((faction) => (
          <li key={faction.id} className="text-lg">
            <span style={{ color: faction.colour }}>{faction.name}</span>{" "}
            <span className="text-gothic text-accent">{faction.total}</span>
          </li>
        ))}
      </ul>

      {turns.map((turn) => (
        <section key={turn} className="mt-8">
          <h2 className="text-gothic text-2xl tracking-widest text-muted-foreground">
            Turn {turn}
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {moments
              .filter((moment) => (moment.turn ?? 0) === turn)
              .map((moment) => (
                <figure
                  key={moment.id}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  {moment.hero?.url ? (
                    <img
                      src={moment.hero.url}
                      alt={moment.body ?? moment.hero.alt_text ?? "Campaign photo"}
                      loading="lazy"
                      className="w-full"
                    />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-base text-muted-foreground">
                      {moment.body ?? "Photo unavailable"}
                    </div>
                  )}
                  {(moment.body || moment.category) && (
                    <figcaption className="dispatch border-t border-border px-3 py-2 text-base text-muted-foreground">
                      {moment.category && (
                        <span className="text-gothic mr-2 text-sm tracking-widest text-accent capitalize">
                          {moment.category}
                        </span>
                      )}
                      {moment.body}
                    </figcaption>
                  )}
                </figure>
              ))}
          </div>
        </section>
      ))}
    </main>
  );
}
