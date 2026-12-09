import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SenderBadge } from "./SenderBadge";
import { useEventFactions } from "./hooks";
import { sendersHaveVoiceColumn, useEventMedia, useEventSenders, uploadMedia } from "./media";
import { voicePreset } from "./voicePresets";
import { VoicePicker } from "./VoxStudio";

const VOICE_MIGRATION_MESSAGE =
  "Voices need a small database update (migration 0039). Ask Lovable to apply pending migrations, then try again.";

/** Adds voice_preset to a sender save only when there is something to store, so saves still work before the migration. */
function withVoice<T extends object>(payload: T, voice: string | null, hadVoice: boolean) {
  if (!voice && !hadVoice) return payload;
  if (!sendersHaveVoiceColumn()) throw new Error(VOICE_MIGRATION_MESSAGE);
  return { ...payload, voice_preset: voice };
}

export function SendersTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const senders = useEventSenders(eventId);
  const media = useEventMedia(eventId);
  const factions = useEventFactions(eventId);
  const fileInput = useRef<HTMLInputElement>(null);
  const editFileInput = useRef<HTMLInputElement>(null);

  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [accent, setAccent] = useState("#c9a227");
  const [factionId, setFactionId] = useState("");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [voice, setVoice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editAccent, setEditAccent] = useState("#c9a227");
  const [editFactionId, setEditFactionId] = useState("");
  const [editAvatarId, setEditAvatarId] = useState<string | null>(null);
  const [editVoice, setEditVoice] = useState<string | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["senders", eventId] });
    queryClient.invalidateQueries({ queryKey: ["media", eventId] });
  };

  const upload = useMutation({
    mutationFn: async (file: File) => uploadMedia(eventId, file, name.trim() || "Sender portrait"),
    onSuccess: (row) => {
      setAvatarId(row.id);
      invalidate();
      toast.success("Portrait uploaded.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const uploadEdit = useMutation({
    mutationFn: async (file: File) =>
      uploadMedia(eventId, file, editName.trim() || "Sender portrait"),
    onSuccess: (row) => {
      setEditAvatarId(row.id);
      invalidate();
      toast.success("Portrait replaced.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Give the sender a name.");
      const { error } = await supabase.from("senders").insert(
        withVoice(
          {
            event_id: eventId,
            name: name.trim(),
            title: title.trim() || null,
            accent_colour: accent,
            faction_id: factionId || null,
            avatar_media_id: avatarId,
          },
          voice,
          false,
        ),
      );
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setTitle("");
      setAvatarId(null);
      setFactionId("");
      setVoice(null);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const update = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      if (!editName.trim()) throw new Error("Give the sender a name.");
      const before = senders.data?.find((row) => row.id === editingId);
      const { error } = await supabase
        .from("senders")
        .update(
          withVoice(
            {
              name: editName.trim(),
              title: editTitle.trim() || null,
              accent_colour: editAccent,
              faction_id: editFactionId || null,
              avatar_media_id: editAvatarId,
            },
            editVoice,
            Boolean(before?.voice_preset),
          ),
        )
        .eq("id", editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      invalidate();
      toast.success("Sender updated.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("senders").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const avatarFor = (id: string | null) =>
    (media.data ?? []).find((row) => row.id === id) ?? null;

  return (
    <div className="space-y-6">
      <form
        className="panel space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="sender-name" className="text-base">
              Name
            </Label>
            <Input
              id="sender-name"
              className="h-13 text-lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Marshal Kolb"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sender-title" className="text-base">
              Title
            </Label>
            <Input
              id="sender-title"
              className="h-13 text-lg"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Spine Command"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-base">Faction (optional)</Label>
            <Select value={factionId} onValueChange={setFactionId}>
              <SelectTrigger className="!h-13 text-lg" aria-label="Sender faction">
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
          </div>
          <div className="space-y-2">
            <Label htmlFor="sender-accent" className="text-base">
              Accent colour
            </Label>
            <input
              id="sender-accent"
              type="color"
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
              className="h-13 w-20 cursor-pointer rounded-md border border-input bg-card"
            />
          </div>
          <div className="sm:col-span-2">
            <VoicePicker id="sender-voice" label="Vox voice (optional)" value={voice} onChange={setVoice} allowNone />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-13 text-lg"
            disabled={upload.isPending}
            onClick={() => fileInput.current?.click()}
          >
            <Upload className="mr-2 size-5" aria-hidden />
            {upload.isPending ? "Uploading…" : "Portrait"}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = "";
            }}
          />
          {avatarId && (
            <SenderBadge
              sender={{ name: name || "Sender", title: title || null, accent_colour: accent }}
              avatar={avatarFor(avatarId)}
            />
          )}
        </div>

        <Button type="submit" className="h-13 w-full text-lg sm:w-auto">
          <Plus className="mr-2 size-5" aria-hidden /> Add sender
        </Button>
      </form>

      <ul className="space-y-3">
        {(senders.data?.length ?? 0) === 0 && (
          <li className="text-lg text-muted-foreground">No senders yet.</li>
        )}
        {senders.data?.map((sender) =>
          editingId === sender.id ? (
            <li key={sender.id} className="panel space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-base">Name</Label>
                  <Input
                    className="h-13 text-lg"
                    aria-label="Sender name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Title</Label>
                  <Input
                    className="h-13 text-lg"
                    aria-label="Sender title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Faction (optional)</Label>
                  <Select value={editFactionId} onValueChange={setEditFactionId}>
                    <SelectTrigger className="!h-13 text-lg" aria-label="Edit sender faction">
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
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Accent colour</Label>
                  <input
                    type="color"
                    aria-label="Edit accent colour"
                    value={editAccent}
                    onChange={(e) => setEditAccent(e.target.value)}
                    className="h-13 w-20 cursor-pointer rounded-md border border-input bg-card"
                  />
                </div>
                <div className="sm:col-span-2">
                  <VoicePicker
                    id={`sender-voice-${sender.id}`}
                    label="Vox voice"
                    value={editVoice}
                    onChange={setEditVoice}
                    allowNone
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="h-13 text-lg"
                  disabled={uploadEdit.isPending}
                  onClick={() => editFileInput.current?.click()}
                >
                  <Upload className="mr-2 size-5" aria-hidden />
                  {uploadEdit.isPending ? "Uploading…" : "Replace portrait"}
                </Button>
                <input
                  ref={editFileInput}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadEdit.mutate(file);
                    e.target.value = "";
                  }}
                />
                {editAvatarId && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-13 text-lg"
                    onClick={() => setEditAvatarId(null)}
                  >
                    Clear portrait
                  </Button>
                )}
              </div>

              <div className="flex gap-3">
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
              </div>
            </li>
          ) : (
            <li key={sender.id} className="panel flex items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <SenderBadge sender={sender} avatar={avatarFor(sender.avatar_media_id)} />
                <p className="mt-1 text-sm text-muted-foreground">
                  Voice: {voicePreset(sender.voice_preset)?.name ?? "none"}
                </p>
              </div>
              <Button
                variant="outline"
                className="h-12 text-base"
                onClick={() => {
                  setEditingId(sender.id);
                  setEditName(sender.name);
                  setEditTitle(sender.title ?? "");
                  setEditAccent(sender.accent_colour);
                  setEditFactionId(sender.faction_id ?? "");
                  setEditAvatarId(sender.avatar_media_id);
                  setEditVoice(sender.voice_preset);
                }}
              >
                <Pencil className="mr-2 size-4" aria-hidden /> Edit
              </Button>
              <Button
                variant="ghost"
                className="h-12 text-destructive"
                onClick={() => remove.mutate(sender.id)}
                aria-label={`Remove ${sender.name}`}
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
