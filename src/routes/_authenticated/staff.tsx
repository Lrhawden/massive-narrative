import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Trash2, UserPlus } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({
    meta: [
      { title: "Staff Access — Massive Narrative" },
      { name: "description", content: "Choose who can sign in as staff and what they can run." },
    ],
  }),
  component: StaffAccessPage,
});

type Role = "owner" | "admin" | "staff";

type StaffMember = {
  email: string;
  role: Role;
  created_at: string;
  user_id: string | null;
  display_name: string | null;
  event_ids: string[];
};

type AccessStatus = { role: Role | null; owner_exists: boolean };

const roles: { value: Role; label: string; hint: string }[] = [
  { value: "owner", label: "Owner", hint: "Runs every event and manages staff access" },
  { value: "admin", label: "Admin", hint: "Creates events and runs every event" },
  { value: "staff", label: "Staff", hint: "Runs only the events ticked for them" },
];

function StaffAccessPage() {
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: ["staff-access", "status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_access_status");
      if (error) throw error;
      return data as unknown as AccessStatus;
    },
  });

  const isOwner = status.data?.role === "owner";

  const claim = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("staff_access_claim_owner");
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff-access"] });
      toast.success("You are now the owner.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-gothic text-sm text-accent">Massive Narrative</p>
          <h1 className="text-3xl text-foreground">Staff access</h1>
        </div>
        <Button asChild variant="outline" size="lg" className="h-12">
          <Link to="/events">
            <ArrowLeft className="mr-2 size-5" aria-hidden /> Events
          </Link>
        </Button>
      </header>

      {status.isLoading && <p className="mt-8 text-muted-foreground">Loading…</p>}
      {status.error && (
        <p className="mt-8 text-destructive">Couldn't load staff access: {status.error.message}</p>
      )}

      {status.data && !isOwner && (
        <section className="panel mt-8 p-6">
          {status.data.role === "admin" && !status.data.owner_exists ? (
            <>
              <h2 className="text-xl text-foreground">No owner yet</h2>
              <p className="mt-2 text-base text-muted-foreground">
                The owner decides who can sign in as staff and what each person can run. Nobody
                holds that role yet, so as an admin you can take it.
              </p>
              <Button
                size="lg"
                className="mt-4 h-13 text-lg"
                onClick={() => claim.mutate()}
                disabled={claim.isPending}
              >
                {claim.isPending && <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />}
                Become the owner
              </Button>
            </>
          ) : (
            <>
              <h2 className="text-xl text-foreground">Owners only</h2>
              <p className="mt-2 text-base text-muted-foreground">
                Only an owner can change who has staff access. Ask an owner if someone needs adding.
              </p>
            </>
          )}
        </section>
      )}

      {isOwner && <StaffManager />}
    </main>
  );
}

function StaffManager() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("staff");

  const staff = useQuery({
    queryKey: ["staff-access", "list"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("staff_access_list");
      if (error) throw error;
      return data as unknown as StaffMember[];
    },
  });

  const events = useQuery({
    queryKey: ["staff-access", "events"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id, name")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["staff-access"] });
  const onError = (error: Error) => toast.error(error.message);

  const save = useMutation({
    mutationFn: async (input: { email: string; role: Role; isNew: boolean }) => {
      const { error } = await supabase.rpc("staff_access_save", {
        _email: input.email,
        _role: input.role,
      });
      if (error) throw error;
      return input;
    },
    onSuccess: (input) => {
      if (input.isNew) {
        setEmail("");
        setRole("staff");
        toast.success(`${input.email} can now create a staff account.`);
      } else {
        toast.success(`${input.email} is now ${input.role}.`);
      }
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: async (target: string) => {
      const { error } = await supabase.rpc("staff_access_remove", { _email: target });
      if (error) throw error;
      return target;
    },
    onSuccess: (target) => {
      toast.success(`${target} no longer has staff access.`);
      refresh();
    },
    onError,
  });

  const setEvent = useMutation({
    mutationFn: async (input: { email: string; eventId: string; granted: boolean }) => {
      const { error } = await supabase.rpc("staff_access_set_event", {
        _email: input.email,
        _event_id: input.eventId,
        _granted: input.granted,
      });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError,
  });

  return (
    <>
      <section className="panel mt-8 p-6">
        <h2 className="text-xl text-foreground">Add a person</h2>
        <p className="mt-1 text-base text-muted-foreground">
          They then create their own account from the staff login page using this email.
        </p>
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = email.trim().toLowerCase();
            if (!clean) return;
            save.mutate({ email: clean, role, isNew: true });
          }}
        >
          <div className="flex-1 space-y-2">
            <Label htmlFor="staff-email" className="text-base">
              Email
            </Label>
            <Input
              id="staff-email"
              type="email"
              required
              className="h-13 text-lg"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-2 sm:w-40">
            <Label htmlFor="staff-role" className="text-base">
              Role
            </Label>
            <RoleSelect id="staff-role" value={role} onChange={setRole} />
          </div>
          <Button type="submit" size="lg" className="h-13 text-lg" disabled={save.isPending}>
            <UserPlus className="mr-2 size-5" aria-hidden /> Add
          </Button>
        </form>
        <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
          {roles.map((r) => (
            <li key={r.value}>
              <span className="text-foreground">{r.label}</span> — {r.hint}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 space-y-3">
        {staff.isLoading && <p className="text-muted-foreground">Loading staff…</p>}
        {staff.error && <p className="text-destructive">{staff.error.message}</p>}
        {staff.data?.map((member) => (
          <article key={member.email} className="panel p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg text-foreground">
                  {member.display_name ?? member.email}
                </h3>
                <p className="truncate text-sm text-muted-foreground">
                  {member.display_name ? `${member.email} · ` : ""}
                  {member.user_id ? "Account created" : "Not signed up yet"}
                </p>
              </div>
              <div className="w-36">
                <RoleSelect
                  value={member.role}
                  label={`Role for ${member.email}`}
                  disabled={save.isPending}
                  onChange={(next) => {
                    if (next !== member.role) {
                      save.mutate({ email: member.email, role: next, isNew: false });
                    }
                  }}
                />
              </div>
              <RemoveButton
                email={member.email}
                pending={remove.isPending}
                onConfirm={() => remove.mutate(member.email)}
              />
            </div>

            {member.role === "staff" && (
              <div className="mt-4 border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">Events they can run</p>
                {!member.user_id ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    You can tick events once they have created their account.
                  </p>
                ) : events.data?.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">No events yet.</p>
                ) : (
                  <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                    {events.data?.map((event) => {
                      const id = `${member.email}-${event.id}`;
                      return (
                        <li key={event.id} className="flex items-center gap-3">
                          <Checkbox
                            id={id}
                            className="size-5"
                            checked={member.event_ids.includes(event.id)}
                            disabled={setEvent.isPending}
                            onCheckedChange={(checked) =>
                              setEvent.mutate({
                                email: member.email,
                                eventId: event.id,
                                granted: checked === true,
                              })
                            }
                          />
                          <Label htmlFor={id} className="truncate text-base">
                            {event.name}
                          </Label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
    </>
  );
}

function RoleSelect({
  id,
  value,
  label,
  disabled,
  onChange,
}: {
  id?: string;
  value: Role;
  label?: string;
  disabled?: boolean;
  onChange: (role: Role) => void;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as Role)}
      disabled={disabled ?? false}
    >
      <SelectTrigger id={id} aria-label={label} className="h-13 text-base">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r.value} value={r.value} className="text-base">
            {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RemoveButton({
  email,
  pending,
  onConfirm,
}: {
  email: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-12 shrink-0 text-destructive hover:text-destructive"
          aria-label={`Remove ${email}`}
          title="Remove access"
          disabled={pending}
        >
          <Trash2 className="size-5" aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {email}?</AlertDialogTitle>
          <AlertDialogDescription className="text-base leading-relaxed">
            They lose staff access straight away, including any events ticked for them. You can add
            them again later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep access</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Remove access</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
