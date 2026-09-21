import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Staff Login — Massive Narrative" },
      {
        name: "description",
        content: "Admins and dungeon masters sign in to create and run campaign events.",
      },
      { property: "og:title", content: "Staff Login — Massive Narrative" },
      {
        property: "og:description",
        content: "Admins and dungeon masters sign in to run campaign events.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const { data: allowed, error: allowError } = await supabase.rpc("is_staff_email_allowed", {
        _email: cleanEmail,
      });
      if (allowError) throw allowError;
      if (!allowed) {
        toast.error("This email address isn't approved for staff access.");
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        const userId = data.user?.id;
        if (userId) {
          const { error: profileError } = await supabase
            .from("profiles")
            .insert({ id: userId, display_name: displayName.trim() || cleanEmail.split("@")[0]! });
          if (profileError && profileError.code !== "23505") throw profileError;
        }
        if (!data.session) {
          toast.success("Account created. Check your email to confirm, then sign in.");
          setMode("signin");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
      }

      const { data: stillAllowed } = await supabase.rpc("current_user_is_allowed");
      if (!stillAllowed) {
        await supabase.auth.signOut();
        toast.error("This email address isn't approved for staff access.");
        return;
      }

      navigate({ to: "/events" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }


  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-8 px-5 py-14">
      <header className="text-center">
        <h1 className="text-3xl text-foreground">Staff Login</h1>
        <p className="mt-2 text-muted-foreground">
          {mode === "signin" ? "Sign in to run your events." : "Create a staff account."}
        </p>
      </header>

      <form onSubmit={handleSubmit} className="panel space-y-4 p-6">
        {mode === "signup" && (
          <div className="space-y-2">
            <Label htmlFor="name" className="text-base">
              Display name
            </Label>
            <Input
              id="name"
              className="h-13 text-lg"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Magos Ferrum"
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="email" className="text-base">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            required
            className="h-13 text-lg"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password" className="text-base">
            Password
          </Label>
          <Input
            id="password"
            type="password"
            required
            minLength={6}
            className="h-13 text-lg"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" size="lg" className="h-14 w-full text-lg" disabled={busy}>
          {busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"}
        </Button>
        <button
          type="button"
          className="w-full py-2 text-base text-accent underline-offset-4 hover:underline"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "Need a staff account? Sign up" : "Already have an account? Sign in"}
        </button>
      </form>

      <Link to="/" className="text-center text-base text-muted-foreground hover:text-foreground">
        Back to the entrance
      </Link>
    </main>
  );
}
