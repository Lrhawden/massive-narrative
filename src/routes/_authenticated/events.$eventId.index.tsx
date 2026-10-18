import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Plus, Printer, Trash2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { generateLoginCode } from "@/lib/codes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApprovalsTab } from "@/components/event/ApprovalsTab";
import { DashboardTab } from "@/components/event/DashboardTab";
import { EffectsTab } from "@/components/event/EffectsTab";
import { RulesTab } from "@/components/event/RulesTab";
import { VictoryTab } from "@/components/event/VictoryTab";
import { TrackersTab } from "@/components/event/TrackersTab";
import { EffectLibraryTab } from "@/components/event/EffectLibraryTab";
import { ImportExportTab } from "@/components/event/ImportExportTab";
import { MediaTab } from "@/components/event/MediaTab";
import { MomentsTab } from "@/components/event/MomentsTab";
import { MomentCamera } from "@/components/event/MomentCamera";

import { ObjectivesTab } from "@/components/event/ObjectivesTab";
import { ScoresTab } from "@/components/event/ScoresTab";
import { SendersTab } from "@/components/event/SendersTab";
import { usePendingApprovalCount } from "@/components/event/claims";
import { PlayerPortraitCell } from "@/components/event/PlayerPortraitCell";


export const Route = createFileRoute("/_authenticated/events/$eventId/")({
  head: () => ({ meta: [
    { title: "Campaign Control — Massive Narrative" },
    { name: "description", content: "Manage campaign turns, dispatches, players and house rules." },
    { property: "og:title", content: "Campaign Control — Massive Narrative" },
    { property: "og:description", content: "Manage campaign turns, dispatches, players and house rules." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  validateSearch: (search: Record<string, unknown>) => ({
    tab: typeof search["tab"] === "string" ? (search["tab"] as string) : undefined,
  }),
  component: EventDetail,
});

function EventDetail() {
  const { eventId } = Route.useParams();
  const { tab: initialTab } = Route.useSearch();
  const pendingCount = usePendingApprovalCount(eventId);



  const event = useQuery({
    queryKey: ["event", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events")
        .select("id, name, status, current_turn")
        .eq("id", eventId)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const currentTurn = event.data?.current_turn ?? 0;
  const [tab, setTab] = useState(initialTab ?? "dashboard");
  const queryClient = useQueryClient();
  const [editingEvent, setEditingEvent] = useState(false);
  const [eventName, setEventName] = useState("");
  const [eventStatus, setEventStatus] = useState("setup");

  const saveEvent = useMutation({
    mutationFn: async () => {
      if (!eventName.trim()) throw new Error("Give the event a name.");
      const { error } = await supabase
        .from("events")
        .update({ name: eventName.trim(), status: eventStatus })
        .eq("id", eventId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingEvent(false);
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
      toast.success("Event updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-8">
      <Link to="/events" className="inline-flex items-center gap-2 text-base text-accent">
        <ArrowLeft className="size-5" aria-hidden /> All events
      </Link>

      <header className="mt-4">
        {editingEvent ? (
          <div className="panel space-y-3 p-5">
            <div className="space-y-2">
              <Label className="text-base">Event name</Label>
              <Input
                className="h-13 text-lg"
                aria-label="Event name"
                value={eventName}
                onChange={(e) => setEventName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-base">Status</Label>
              <Select value={eventStatus} onValueChange={setEventStatus}>
                <SelectTrigger className="!h-13 text-lg" aria-label="Event status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["setup", "prep", "narrative", "complete"].map((option) => (
                    <SelectItem key={option} value={option} className="text-lg capitalize">
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-3">
              <Button className="h-13 text-lg" onClick={() => saveEvent.mutate()}>
                Save
              </Button>
              <Button
                variant="outline"
                className="h-13 text-lg"
                onClick={() => setEditingEvent(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-3xl text-foreground">{event.data?.name ?? "Event"}</h1>
              <p className="mt-1 text-lg text-muted-foreground">
                {event.data?.status} · turn {event.data?.current_turn ?? 0}
              </p>
            </div>
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => {
                setEventName(event.data?.name ?? "");
                setEventStatus(event.data?.status ?? "setup");
                setEditingEvent(true);
              }}
            >
              <Pencil className="mr-2 size-4" aria-hidden /> Edit
            </Button>
          </div>
        )}
      </header>


      <Tabs value={tab} onValueChange={setTab} className="mt-8">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1">
          <TabsTrigger value="dashboard" className="h-11 px-4 text-base">
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="factions" className="h-11 px-4 text-base">
            Factions
          </TabsTrigger>
          <TabsTrigger value="players" className="h-11 px-4 text-base">
            Players
          </TabsTrigger>
          <TabsTrigger value="systems" className="h-11 px-4 text-base">
            Game Systems
          </TabsTrigger>
          <TabsTrigger value="matches" className="h-11 px-4 text-base">
            Matches
          </TabsTrigger>
          <TabsTrigger value="approvals" className="h-11 px-4 text-base">
            Approvals
            {(pendingCount.data ?? 0) > 0 && (
              <span className="text-gothic ml-2 rounded-full bg-primary px-2 py-0.5 text-sm text-primary-foreground">
                {pendingCount.data}
              </span>
            )}
          </TabsTrigger>

          <TabsTrigger value="effects" className="h-11 px-4 text-base">
            Effects
          </TabsTrigger>
          <TabsTrigger value="library" className="h-11 px-4 text-base">
            Library
          </TabsTrigger>
          <TabsTrigger value="objectives" className="h-11 px-4 text-base">
            Objectives
          </TabsTrigger>
          <TabsTrigger value="trackers" className="h-11 px-4 text-base">
            Trackers
          </TabsTrigger>
          <TabsTrigger value="rules" className="h-11 px-4 text-base">
            Rules
          </TabsTrigger>
          <TabsTrigger value="victory" className="h-11 px-4 text-base">
            Victory
          </TabsTrigger>
          <TabsTrigger value="scores" className="h-11 px-4 text-base">
            Scores
          </TabsTrigger>
          <TabsTrigger value="senders" className="h-11 px-4 text-base">
            Senders
          </TabsTrigger>
          <TabsTrigger value="media" className="h-11 px-4 text-base">
            Media
          </TabsTrigger>
          <TabsTrigger value="moments" className="h-11 px-4 text-base">
            Photos
          </TabsTrigger>
          <TabsTrigger value="pack" className="h-11 px-4 text-base">
            Import / Export
          </TabsTrigger>

        </TabsList>

        <TabsContent value="dashboard" className="mt-6">
          <DashboardTab
            eventId={eventId}
            currentTurn={currentTurn}
            status={event.data?.status ?? "setup"}
            onOpenApprovals={() => setTab("approvals")}
          />
        </TabsContent>
        <TabsContent value="factions" className="mt-6">
          <FactionsTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="players" className="mt-6">
          <PlayersTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="systems" className="mt-6">
          <SystemsTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="matches" className="mt-6">
          <MatchesTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="approvals" className="mt-6">
          <ApprovalsTab eventId={eventId} currentTurn={currentTurn} />
        </TabsContent>
        <TabsContent value="effects" className="mt-6">
          <EffectsTab eventId={eventId} currentTurn={currentTurn} />
        </TabsContent>
        <TabsContent value="library" className="mt-6">
          <EffectLibraryTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="objectives" className="mt-6">
          <ObjectivesTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="trackers" className="mt-6">
          <TrackersTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="rules" className="mt-6">
          <RulesTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="victory" className="mt-6">
          <VictoryTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="scores" className="mt-6">
          <ScoresTab eventId={eventId} currentTurn={currentTurn} />
        </TabsContent>
        <TabsContent value="senders" className="mt-6">
          <SendersTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="media" className="mt-6">
          <MediaTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="moments" className="mt-6">
          <MomentsTab eventId={eventId} />
        </TabsContent>
        <TabsContent value="pack" className="mt-6">
          <ImportExportTab eventId={eventId} eventName={event.data?.name ?? "campaign"} />
        </TabsContent>
      </Tabs>

      <MomentCamera eventId={eventId} turn={currentTurn} />
    </main>

  );
}

function useFactions(eventId: string) {
  return useQuery({
    queryKey: ["factions", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("factions")
        .select("id, name, colour")
        .eq("event_id", eventId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function usePlayers(eventId: string) {
  return useQuery({
    queryKey: ["players", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("id, display_name, login_code, faction_id, factions(name, colour)")
        .eq("event_id", eventId)
        .order("display_name");
      if (error) throw error;
      return data;
    },
  });
}

function useSystems(eventId: string) {
  return useQuery({
    queryKey: ["systems", eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_systems")
        .select("id, name, sort_order")
        .eq("event_id", eventId)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function FactionsTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const factions = useFactions(eventId);
  const [name, setName] = useState("");
  const [colour, setColour] = useState("#8b1e1e");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColour, setEditColour] = useState("#8b1e1e");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["factions", eventId] });

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("factions")
        .insert({ event_id: eventId, name: name.trim(), colour });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!editName.trim()) throw new Error("Give the faction a name.");
      const { error } = await supabase
        .from("factions")
        .update({ name: editName.trim(), colour: editColour })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["players", eventId] });
      toast.success("Faction updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("factions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <form
        className="panel flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate();
        }}
      >
        <div className="flex-1 space-y-2">
          <Label htmlFor="faction-name" className="text-base">
            Faction name
          </Label>
          <Input
            id="faction-name"
            className="h-13 text-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Death Korps of Krieg"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="faction-colour" className="text-base">
            Colour
          </Label>
          <input
            id="faction-colour"
            type="color"
            value={colour}
            onChange={(e) => setColour(e.target.value)}
            className="h-13 w-20 cursor-pointer rounded-md border border-input bg-card"
          />
        </div>
        <Button type="submit" size="lg" className="h-13 text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Add
        </Button>
      </form>

      <ul className="space-y-3">
        {factions.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No factions yet.</li>
        )}
        {factions.data?.map((faction) =>
          editingId === faction.id ? (
            <li key={faction.id} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label className="text-base">Faction name</Label>
                <Input
                  className="h-13 text-lg"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  aria-label="Faction name"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-base">Colour</Label>
                <input
                  type="color"
                  aria-label="Faction colour"
                  value={editColour}
                  onChange={(e) => setEditColour(e.target.value)}
                  className="h-13 w-20 cursor-pointer rounded-md border border-input bg-card"
                />
              </div>
              <Button className="h-13 text-lg" onClick={() => update.mutate()}>
                Save
              </Button>
              <Button
                variant="outline"
                className="h-13 text-lg"
                onClick={() => setEditingId(null)}
              >
                Cancel
              </Button>
            </li>
          ) : (
            <li key={faction.id} className="panel flex items-center gap-4 p-4">
              <span
                className="size-8 shrink-0 rounded-full border border-border"
                style={{ backgroundColor: faction.colour }}
                aria-hidden
              />
              <span className="flex-1 text-lg text-foreground">{faction.name}</span>
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => {
                  setEditingId(faction.id);
                  setEditName(faction.name);
                  setEditColour(faction.colour);
                }}
              >
                <Pencil className="mr-2 size-4" aria-hidden /> Edit
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(faction.id)}
                aria-label={`Remove ${faction.name}`}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}


function PlayersTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const players = usePlayers(eventId);
  const factions = useFactions(eventId);
  const [name, setName] = useState("");
  const [factionId, setFactionId] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editFactionId, setEditFactionId] = useState("");
  const [editCode, setEditCode] = useState("");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["players", eventId] });

  const add = useMutation({
    mutationFn: async () => {
      for (let attempt = 0; attempt < 6; attempt++) {
        const { error } = await supabase.from("players").insert({
          event_id: eventId,
          display_name: name.trim(),
          faction_id: factionId || null,
          login_code: generateLoginCode(),
        });
        if (!error) return;
        if (error.code !== "23505") throw error;
      }
      throw new Error("Could not generate a unique code. Try again.");
    },
    onSuccess: () => {
      setName("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!editName.trim()) throw new Error("Give the player a name.");
      const code = editCode.trim().toUpperCase();
      if (code.length !== 6) throw new Error("Codes must be 6 characters.");
      const { error } = await supabase
        .from("players")
        .update({
          display_name: editName.trim(),
          faction_id: editFactionId || null,
          login_code: code,
        })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast.success("Player updated.");
    },
    onError: (error: Error) =>
      toast.error(
        error.message.includes("duplicate") ? "That code is already in use." : error.message,
      ),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("players").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <form
        className="panel flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate();
        }}
      >
        <div className="flex-1 space-y-2">
          <Label htmlFor="player-name" className="text-base">
            Player name
          </Label>
          <Input
            id="player-name"
            className="h-13 text-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Sergeant Harker"
          />
        </div>
        <div className="space-y-2 sm:w-56">
          <Label className="text-base">Faction</Label>
          <Select value={factionId} onValueChange={setFactionId}>
            <SelectTrigger className="!h-13 text-lg" aria-label="Faction">
              <SelectValue placeholder="Choose faction" />
            </SelectTrigger>
            <SelectContent>
              {factions.data?.map((faction) => (
                <SelectItem key={faction.id} value={faction.id} className="text-lg">
                  {faction.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" size="lg" className="h-13 text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Add
        </Button>
      </form>

      <div className="flex justify-end">
        <Button asChild variant="outline" size="lg" className="h-12">
          <a
            href={`/events/${eventId}/print`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center"
          >
            <Printer className="mr-2 size-5" aria-hidden /> Print code slips
          </a>
        </Button>
      </div>

      <div className="panel overflow-x-auto p-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-base">Player</TableHead>
              <TableHead className="text-base">Faction</TableHead>
              <TableHead className="text-base">Code</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {players.data?.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-lg text-muted-foreground">
                  No players yet.
                </TableCell>
              </TableRow>
            )}
            {players.data?.map((player) =>
              editingId === player.id ? (
                <TableRow key={player.id}>
                  <TableCell>
                    <Input
                      className="h-12 text-lg"
                      aria-label="Player name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </TableCell>
                  <TableCell>
                    <Select value={editFactionId} onValueChange={setEditFactionId}>
                      <SelectTrigger className="!h-12 text-lg" aria-label="Player faction">
                        <SelectValue placeholder="No faction" />
                      </SelectTrigger>
                      <SelectContent>
                        {factions.data?.map((faction) => (
                          <SelectItem key={faction.id} value={faction.id} className="text-lg">
                            {faction.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Input
                      className="code-slab h-12 text-lg uppercase"
                      aria-label="Login code"
                      maxLength={6}
                      value={editCode}
                      onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button className="h-12 text-base" onClick={() => update.mutate()}>
                        Save
                      </Button>
                      <Button
                        variant="outline"
                        className="h-12 text-base"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                <TableRow key={player.id}>
                  <TableCell className="text-lg text-foreground">
                    <div className="flex items-center gap-3">
                      <PlayerPortraitCell
                        eventId={eventId}
                        playerId={player.id}
                        playerName={player.display_name}
                      />
                      {player.display_name}
                    </div>
                  </TableCell>
                  <TableCell className="text-lg" style={{ color: player.factions?.colour }}>
                    {player.factions?.name ?? "—"}
                  </TableCell>
                  <TableCell className="code-slab text-xl text-foreground">
                    {player.login_code}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        className="h-12 text-base"
                        onClick={() => {
                          setEditingId(player.id);
                          setEditName(player.display_name);
                          setEditFactionId(player.faction_id ?? "");
                          setEditCode(player.login_code);
                        }}
                      >
                        <Pencil className="mr-2 size-4" aria-hidden /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="lg"
                        className="h-12 text-destructive"
                        onClick={() => remove.mutate(player.id)}
                        aria-label={`Remove ${player.display_name}`}
                      >
                        <Trash2 className="size-5" aria-hidden />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ),
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}


function SystemsTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const systems = useSystems(eventId);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");


  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("game_systems").insert({
        event_id: eventId,
        name: name.trim(),
        sort_order: systems.data?.length ?? 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      queryClient.invalidateQueries({ queryKey: ["systems", eventId] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!editName.trim()) throw new Error("Give the system a name.");
      const { error } = await supabase
        .from("game_systems")
        .update({ name: editName.trim() })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["systems", eventId] });
      toast.success("Game system updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("game_systems").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["systems", eventId] }),
    onError: (error: Error) => toast.error(error.message),
  });


  return (
    <div className="space-y-6">
      <form
        className="panel flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) add.mutate();
        }}
      >
        <div className="flex-1 space-y-2">
          <Label htmlFor="system-name" className="text-base">
            Game system
          </Label>
          <Input
            id="system-name"
            className="h-13 text-lg"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Kill Team"
          />
        </div>
        <Button type="submit" size="lg" className="h-13 text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Add
        </Button>
      </form>

      <ul className="space-y-3">
        {systems.data?.length === 0 && (
          <li className="text-lg text-muted-foreground">No game systems yet.</li>
        )}
        {systems.data?.map((system) =>
          editingId === system.id ? (
            <li key={system.id} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label className="text-base">Game system</Label>
                <Input
                  className="h-13 text-lg"
                  aria-label="Game system name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>
              <Button className="h-13 text-lg" onClick={() => update.mutate()}>
                Save
              </Button>
              <Button
                variant="outline"
                className="h-13 text-lg"
                onClick={() => setEditingId(null)}
              >
                Cancel
              </Button>
            </li>
          ) : (
            <li key={system.id} className="panel flex items-center gap-4 p-4">
              <span className="flex-1 text-lg text-foreground">{system.name}</span>
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => {
                  setEditingId(system.id);
                  setEditName(system.name);
                }}
              >
                <Pencil className="mr-2 size-4" aria-hidden /> Edit
              </Button>
              <Button
                variant="ghost"
                size="lg"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(system.id)}
                aria-label={`Remove ${system.name}`}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </li>
          ),
        )}

      </ul>
    </div>
  );
}

function MatchesTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const systems = useSystems(eventId);
  const players = usePlayers(eventId);
  const [systemId, setSystemId] = useState<string>("");
  const [matchName, setMatchName] = useState("");
  const [mission, setMission] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editMission, setEditMission] = useState("");
  const [editStatus, setEditStatus] = useState("pending");


  const activeSystem = systemId || systems.data?.[0]?.id || "";

  const matches = useQuery({
    queryKey: ["matches", eventId, activeSystem],
    enabled: Boolean(activeSystem),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("matches")
        .select("id, name, mission, status, match_participants(id, role, player_id)")
        .eq("event_id", eventId)
        .eq("system_id", activeSystem)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const addMatch = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("matches").insert({
        event_id: eventId,
        system_id: activeSystem,
        name: matchName.trim(),
        mission: mission.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setMatchName("");
      setMission("");
      queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeMatch = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("matches").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const addParticipant = useMutation({
    mutationFn: async (vars: { matchId: string; playerId: string; role: string }) => {
      const { error } = await supabase.from("match_participants").insert({
        match_id: vars.matchId,
        player_id: vars.playerId,
        role: vars.role,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const removeParticipant = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("match_participants").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const updateMatch = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!editName.trim()) throw new Error("Give the match a name.");
      const { error } = await supabase
        .from("matches")
        .update({
          name: editName.trim(),
          mission: editMission.trim() || null,
          status: editStatus,
        })
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] });
      toast.success("Match updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateParticipant = useMutation({
    mutationFn: async (vars: { id: string; role: string }) => {
      const { error } = await supabase
        .from("match_participants")
        .update({ role: vars.role })
        .eq("id", vars.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["matches", eventId, activeSystem] }),
    onError: (error: Error) => toast.error(error.message),
  });


  if (systems.data?.length === 0) {
    return (
      <p className="text-lg text-muted-foreground">
        Add a game system first, then create matches inside it.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label className="text-base">Game system</Label>
        <Select value={activeSystem} onValueChange={setSystemId}>
          <SelectTrigger className="!h-13 text-lg" aria-label="Game system filter">
            <SelectValue placeholder="Choose system" />
          </SelectTrigger>
          <SelectContent>
            {systems.data?.map((system) => (
              <SelectItem key={system.id} value={system.id} className="text-lg">
                {system.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <form
        className="panel space-y-3 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (matchName.trim()) addMatch.mutate();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="match-name" className="text-base">
            Match name
          </Label>
          <Input
            id="match-name"
            className="h-13 text-lg"
            value={matchName}
            onChange={(e) => setMatchName(e.target.value)}
            placeholder="Table 3 — Dawn Assault"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="match-mission" className="text-base">
            Mission
          </Label>
          <Input
            id="match-mission"
            className="h-13 text-lg"
            value={mission}
            onChange={(e) => setMission(e.target.value)}
            placeholder="Seize Ground"
          />
        </div>
        <Button type="submit" size="lg" className="h-13 w-full text-lg">
          <Plus className="mr-2 size-5" aria-hidden /> Create match
        </Button>
      </form>

      <div className="space-y-4">
        {matches.data?.length === 0 && (
          <p className="text-lg text-muted-foreground">No matches in this system yet.</p>
        )}
        {matches.data?.map((match) => (
          <article key={match.id} className="panel p-5">
            {editingId === match.id ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label className="text-base">Match name</Label>
                  <Input
                    className="h-13 text-lg"
                    aria-label="Match name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Mission</Label>
                  <Input
                    className="h-13 text-lg"
                    aria-label="Mission"
                    value={editMission}
                    onChange={(e) => setEditMission(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Status</Label>
                  <Select value={editStatus} onValueChange={setEditStatus}>
                    <SelectTrigger className="!h-13 text-lg" aria-label="Match status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["pending", "submitted", "approved", "rejected"].map((option) => (
                        <SelectItem key={option} value={option} className="text-lg capitalize">
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-3">
                  <Button className="h-13 text-lg" onClick={() => updateMatch.mutate()}>
                    Save
                  </Button>
                  <Button
                    variant="outline"
                    className="h-13 text-lg"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl text-foreground">{match.name}</h3>
                  <p className="text-base text-muted-foreground">
                    {match.mission || "No mission set"} · {match.status}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="h-12 text-base"
                    onClick={() => {
                      setEditingId(match.id);
                      setEditName(match.name);
                      setEditMission(match.mission ?? "");
                      setEditStatus(match.status);
                    }}
                  >
                    <Pencil className="mr-2 size-4" aria-hidden /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="h-12 text-destructive"
                    onClick={() => removeMatch.mutate(match.id)}
                    aria-label={`Remove ${match.name}`}
                  >
                    <Trash2 className="size-5" aria-hidden />
                  </Button>
                </div>
              </div>
            )}

            <ul className="mt-4 space-y-2">
              {match.match_participants?.map((participant) => {
                const player = players.data?.find((p) => p.id === participant.player_id);
                return (
                  <li
                    key={participant.id}
                    className="flex items-center gap-3 rounded-md bg-secondary px-3 py-2"
                  >
                    <span className="flex-1 text-lg text-foreground">
                      {player?.display_name ?? "Player"}
                    </span>
                    <Select
                      value={participant.role}
                      onValueChange={(role) =>
                        updateParticipant.mutate({ id: participant.id, role })
                      }
                    >
                      <SelectTrigger
                        className="!h-11 w-36 text-base"
                        aria-label={`Role for ${player?.display_name ?? "player"}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {["attacker", "defender", "player"].map((option) => (
                          <SelectItem key={option} value={option} className="text-lg capitalize">
                            {option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-10 text-destructive"
                      onClick={() => removeParticipant.mutate(participant.id)}
                      aria-label="Remove participant"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>

            <AddParticipant
              players={players.data ?? []}
              onAdd={(playerId, role) =>
                addParticipant.mutate({ matchId: match.id, playerId, role })
              }
            />
          </article>
        ))}
      </div>
    </div>
  );
}

function AddParticipant({
  players,
  onAdd,
}: {
  players: { id: string; display_name: string }[];
  onAdd: (playerId: string, role: string) => void;
}) {
  const [playerId, setPlayerId] = useState("");
  const [role, setRole] = useState("player");

  return (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-2">
        <Label className="text-base">Add participant</Label>
        <Select value={playerId} onValueChange={setPlayerId}>
          <SelectTrigger className="!h-13 text-lg" aria-label="Add participant">
            <SelectValue placeholder="Choose player" />
          </SelectTrigger>
          <SelectContent>
            {players.map((player) => (
              <SelectItem key={player.id} value={player.id} className="text-lg">
                {player.display_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2 sm:w-44">
        <Label className="text-base">Role</Label>
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="!h-13 text-lg" aria-label="Participant role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="attacker" className="text-lg">
              Attacker
            </SelectItem>
            <SelectItem value="defender" className="text-lg">
              Defender
            </SelectItem>
            <SelectItem value="player" className="text-lg">
              Player
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button
        size="lg"
        variant="outline"
        className="h-13 text-lg"
        onClick={() => {
          if (!playerId) {
            toast.error("Choose a player first.");
            return;
          }
          onAdd(playerId, role);
          setPlayerId("");
        }}
      >
        <Plus className="mr-2 size-5" aria-hidden /> Add
      </Button>
    </div>
  );
}
