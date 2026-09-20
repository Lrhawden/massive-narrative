import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { getGalleryFeed } from "@/lib/gallery.functions";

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
  const fetchFeed = useServerFn(getGalleryFeed);

  const feed = useQuery({
    queryKey: ["gallery", token],
    queryFn: () => fetchFeed({ data: { token } }),
    refetchInterval: 5 * 60 * 1000,
  });

  if (feed.isPending) {
    return <p className="p-8 text-lg text-muted-foreground">Loading the gallery…</p>;
  }

  const data = feed.data;
  if (!data) {
    return <p className="p-8 text-lg text-muted-foreground">This gallery link isn't active.</p>;
  }

  const turns = [...new Set(data.moments.map((moment) => moment.turn))].sort((a, b) => b - a);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <h1 className="text-gothic text-4xl tracking-wide text-foreground">{data.event.name}</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        {data.total} {data.total === 1 ? "photo" : "photos"} · turn {data.event.current_turn}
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
            {data.moments
              .filter((moment) => moment.turn === turn)
              .map((moment) => (
                <figure
                  key={moment.id}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  {moment.media.url ? (
                    <img
                      src={moment.media.url}
                      alt={moment.caption ?? moment.media.alt_text ?? "Campaign photo"}
                      loading="lazy"
                      className="w-full"
                    />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-base text-muted-foreground">
                      {moment.caption ?? "Photo unavailable"}
                    </div>
                  )}
                  {(moment.caption || moment.tag) && (
                    <figcaption className="dispatch border-t border-border px-3 py-2 text-base text-muted-foreground">
                      {moment.tag && (
                        <span className="text-gothic mr-2 text-sm tracking-widest text-accent capitalize">
                          {moment.tag}
                        </span>
                      )}
                      {moment.caption}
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
