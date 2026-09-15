import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Shield, Swords } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { claimPlayerCode } from "@/lib/player.functions";
import { normaliseCode } from "@/lib/codes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Massive Narrative — Enter the Campaign" },
      {
        name: "description",
        content:
          "Players enter a six-character code to see their faction and matches. Staff sign in to run the campaign.",
      },
      { property: "og:title", content: "Massive Narrative — Enter the Campaign" },
      {
        property: "og:description",
        content: "Players enter a six-character code. Staff sign in to run the campaign.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const claim = useServerFn(claimPlayerCode);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function handlePlayerLogin(e: React.FormEvent) {
    e.preventDefault();
    const clean = normaliseCode(code);
    if (clean.length !== 6) {
      toast.error("Enter all six characters of your code.");
      return;
    }
    setBusy(true);
    try {
      const { error: anonError } = await supabase.auth.signInAnonymously();
      if (anonError) throw new Error(anonError.message);

      const result = await claim({ data: { code: clean } });
      if (!result.ok) {
        await supabase.auth.signOut();
        toast.error("That code isn't recognised. Check it with your organiser.");
        return;
      }
      navigate({ to: "/play" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign you in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-10 px-5 py-14">
      <header className="text-center">
        <p className="text-gothic text-sm text-accent">Campaign Command</p>
        <h1 className="mt-2 text-4xl leading-tight text-foreground sm:text-5xl">
          Massive Narrative
        </h1>
        <p className="mt-3 text-base text-muted-foreground">
          The war is long. Your part in it starts here.
        </p>
      </header>

      <section className="panel p-6">
        <h2 className="flex items-center gap-2 text-xl text-foreground">
          <Swords className="size-6 text-primary" aria-hidden />
          Player — enter your code
        </h2>
        <form onSubmit={handlePlayerLogin} className="mt-5 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code" className="text-base">
              Six-character code
            </Label>
            <Input
              id="code"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC234"
              value={code}
              onChange={(e) => setCode(normaliseCode(e.target.value))}
              className="code-slab h-16 text-center text-3xl"
            />
          </div>
          <Button type="submit" size="lg" className="h-14 w-full text-lg" disabled={busy}>
            {busy ? "Mustering…" : "Enter the campaign"}
          </Button>
        </form>
      </section>

      <section className="panel p-6">
        <h2 className="flex items-center gap-2 text-xl text-foreground">
          <Shield className="size-6 text-accent" aria-hidden />
          Staff login
        </h2>
        <p className="mt-2 text-muted-foreground">
          Admins and DMs sign in with an email and password.
        </p>
        <Button
          variant="outline"
          size="lg"
          className="mt-4 h-14 w-full text-lg"
          onClick={() => navigate({ to: "/auth" })}
        >
          Staff login
        </Button>
      </section>
    </main>
  );
}
