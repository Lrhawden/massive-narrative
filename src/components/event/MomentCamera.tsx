import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useEventFactions, useEventPlayers } from "./hooks";
import {
  compressPhoto,
  momentTagLabels,
  momentTags,
  publishMoment,
  queuePhoto,
  useMomentQueue,
  type MomentTag,
} from "./moments";

/**
 * The DM's camera: always on screen, one tap to the lens, one tap to post.
 * Everything except the photo itself is optional.
 */
export function MomentCamera({ eventId, turn }: { eventId: string; turn: number }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [tag, setTag] = useState<MomentTag | null>(null);
  const [faction, setFaction] = useState<string | null>(null);
  const [player, setPlayer] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [burst, setBurst] = useState(false);
  const [busy, setBusy] = useState(false);

  const factions = useEventFactions(eventId);
  const players = useEventPlayers(eventId);
  const pending = useMomentQueue(eventId, (count) => {
    toast.success(`${count} queued ${count === 1 ? "photo" : "photos"} posted.`);
    queryClient.invalidateQueries({ queryKey: ["moments", eventId] });
  });

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const reset = () => {
    setPhoto(null);
    setCaption("");
    setTag(null);
    setFaction(null);
    setPlayer(null);
    setDetails(false);
  };

  const shoot = () => {
    if (input.current) {
      input.current.value = "";
      input.current.click();
    }
  };

  const post = async () => {
    if (!photo) return;
    setBusy(true);
    const draft = {
      caption: caption.trim() || null,
      tag,
      turn,
      faction_id: faction,
      player_id: player,
    };
    try {
      await publishMoment(eventId, photo, draft);
      toast.success("Photo is live on the screen.");
      queryClient.invalidateQueries({ queryKey: ["moments", eventId] });
      queryClient.invalidateQueries({ queryKey: ["media", eventId] });
    } catch {
      try {
        await queuePhoto(eventId, photo, draft);
        toast.success("Saved — it will post itself when the connection returns.");
      } catch {
        toast.error("The photo couldn't be saved. Try again.");
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    reset();
    if (burst) setTimeout(shoot, 50);
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            setPhoto(await compressPhoto(file));
          } catch (error) {
            toast.error((error as Error).message);
          }
        }}
      />

      <button
        type="button"
        onClick={shoot}
        aria-label="Take a photo"
        className="fixed right-5 bottom-5 z-50 flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg"
      >
        <Camera className="size-7" aria-hidden />
        {pending > 0 && (
          <span className="absolute -top-1 -right-1 flex size-7 items-center justify-center rounded-full bg-accent text-sm text-accent-foreground">
            {pending}
          </span>
        )}
      </button>

      {photo && (
        <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background/95 p-4">
          <div className="mx-auto w-full max-w-xl space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-lg text-foreground">Turn {turn}</p>
              <Button variant="ghost" className="h-12" onClick={reset} disabled={busy}>
                <X className="mr-2 size-5" aria-hidden /> Discard
              </Button>
            </div>

            {preview && (
              <img
                src={preview}
                alt="The photo just taken"
                className="max-h-[45vh] w-full rounded-lg border border-border object-contain"
              />
            )}

            <Input
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              placeholder="Caption (optional)"
              className="h-13 text-lg"
            />

            <div className="flex flex-wrap gap-2">
              {momentTags.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant={tag === option ? "default" : "outline"}
                  className="h-12 text-base"
                  onClick={() => setTag(tag === option ? null : option)}
                >
                  {momentTagLabels[option]}
                </Button>
              ))}
            </div>

            {!details ? (
              <Button
                variant="ghost"
                className="h-12 text-base"
                onClick={() => setDetails(true)}
              >
                Add faction or player
              </Button>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Select value={faction ?? ""} onValueChange={(value) => setFaction(value || null)}>
                  <SelectTrigger className="h-13 text-base">
                    <SelectValue placeholder="Faction" />
                  </SelectTrigger>
                  <SelectContent>
                    {(factions.data ?? []).map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {row.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={player ?? ""} onValueChange={(value) => setPlayer(value || null)}>
                  <SelectTrigger className="h-13 text-base">
                    <SelectValue placeholder="Player" />
                  </SelectTrigger>
                  <SelectContent>
                    {(players.data ?? []).map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {row.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center gap-3">
              <Switch id="burst" checked={burst} onCheckedChange={setBurst} />
              <Label htmlFor="burst" className="text-base">
                Keep shooting
              </Label>
            </div>

            <Button className="h-14 w-full text-lg" disabled={busy} onClick={() => void post()}>
              {busy && <Loader2 className="mr-2 size-5 animate-spin" aria-hidden />}
              Post
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
