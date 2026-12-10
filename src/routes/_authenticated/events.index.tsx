import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { LogOut, Plus, ShieldCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CloneEvent } from "@/components/event/CloneEvent";
import { DeleteEventButton } from "@/components/event/DeleteEventButton";

export const Route = createFileRoute("/_authenticated/events/")({
  head: () => ({ meta: [
    { title: "Campaign Events — Massive Narrative" },
    { name: "description", content: "Create, clone and open your narrative campaign events." },
    { property: "og:title", content: "Campaign Events — Massive Narrative" },
    { property: "og:description", content: "Create, clone and open your narrative campaign events." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: EventsPage,
});

function EventsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [userId, setUserId] = useState<string | null>(null);

  const events = useQuery({
    queryKey: ["events"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      setUserId(user?.id ?? null);
      if (user) {
        await supabase
          .from("profiles")
          .upsert(
            { id: user.id, display_name: user.email?.split("@")[0] ?? "Staff" },
            { onConflict: "id", ignoreDuplicates: true },
          );
      }
      const { data, error } = await supabase
        .from("events")
        .select("id, name, status, current_turn, created_at, created_by")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const staffRole = useQuery({
    queryKey: ["staff-role"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_staff_role");
      if (error) throw error;
      return data;
    },
  });
  // Owners manage staff access. Before there is an owner, an admin opens the screen to take the role.
  const canManageStaff = staffRole.data === "owner" || staffRole.data === "admin";

  const createEvent = useMutation({
    mutationFn: async (eventName: string) => {
      const { data: userData } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("events")
        .insert({ name: eventName })
        .select("id")
        .single();
      if (error) throw error;
      if (userData.user) {
        await supabase
          .from("event_staff")
          .insert({ event_id: data.id, user_id: userData.user.id, role: "admin" });
      }
      return data;
    },
    onSuccess: () => {
      setName("");
      queryClient.invalidateQueries({ queryKey: ["events"] });
      toast.success("Event created.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-gothic text-sm text-accent">Massive Narrative</p>
          <h1 className="text-3xl text-foreground">Events</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManageStaff && (
            <Button asChild variant="outline" size="lg" className="h-12">
              <Link to="/staff">
                <ShieldCheck className="mr-2 size-5" aria-hidden /> Staff access
              </Link>
            </Button>
          )}
          <Button variant="outline" size="lg" onClick={signOut} className="h-12">
            <LogOut className="mr-2 size-5" aria-hidden /> Sign out
          </Button>
        </div>
      </header>

      <section className="panel mt-8 p-6">
        {staffRole.data === "staff" && (
          <p className="text-base text-muted-foreground">
            You can run the events an owner has ticked for you. Only admins create new events.
          </p>
        )}
        <h2 className="text-xl text-foreground" hidden={staffRole.data === "staff"}>
          Create event
        </h2>
        <form
          hidden={staffRole.data === "staff"}
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            createEvent.mutate(name.trim());
          }}
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor="event-name" className="text-base">
              Event name
            </Label>
            <Input
              id="event-name"
              className="h-13 text-lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Siege of Vraks"
            />
          </div>
          <Button type="submit" size="lg" className="h-13 text-lg" disabled={createEvent.isPending}>
            <Plus className="mr-2 size-5" aria-hidden /> Create
          </Button>
        </form>

        <CloneEvent events={events.data ?? undefined} />
      </section>

      <section className="mt-8 space-y-3">
        {events.isLoading && <p className="text-muted-foreground">Loading events…</p>}
        {events.data?.length === 0 && (
          <p className="text-muted-foreground">No events yet. Create your first campaign above.</p>
        )}
        {events.data?.map((event) => (
          <article key={event.id} className="panel flex items-center gap-2 p-2 transition-colors hover:border-accent">
            <Link
              to="/events/$eventId"
              params={{ eventId: event.id }}
              search={{ tab: undefined }}
              className="min-w-0 flex-1 px-3 py-3"
            >
              <h3 className="truncate text-xl text-foreground">{event.name}</h3>
              <p className="mt-1 text-base text-muted-foreground">
                {event.status} · turn {event.current_turn}
              </p>
            </Link>
            {event.created_by === userId && (
              <DeleteEventButton eventId={event.id} eventName={event.name} />
            )}
          </article>
        ))}
      </section>
    </main>
  );
}
