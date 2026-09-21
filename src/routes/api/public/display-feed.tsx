import { createFileRoute } from "@tanstack/react-router";

import { getSignedDisplayFeed } from "@/lib/display-feed.server";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const Route = createFileRoute("/api/public/display-feed")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: corsHeaders }),
      POST: async ({ request }) => {
        const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
        if (!body || typeof body.token !== "string" || body.token.trim().length === 0) {
          return Response.json({ error: "Missing display token" }, { status: 400, headers: corsHeaders });
        }

        const payload = await getSignedDisplayFeed(body.token.trim());
        if (!payload) {
          return Response.json({ error: "Display not found" }, { status: 404, headers: corsHeaders });
        }

        return Response.json(payload, { headers: corsHeaders });
      },
    },
  },
});