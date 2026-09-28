import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, X } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { uploadMedia, useMediaUrls } from "./media";

/** DM control for a player's warlord portrait: view, replace or reset. */
export function PlayerPortraitCell({
  eventId,
  playerId,
  playerName,
}: {
  eventId: string;
  playerId: string;
  playerName: string;
}) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const portrait = useQuery({
    queryKey: ["player-portrait", playerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("players")
        .select("avatar_media_id, avatar:media!players_avatar_media_id_fkey(storage_path)")
        .eq("id", playerId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const path = portrait.data?.avatar?.storage_path ?? null;
  const urls = useMediaUrls(path ? [path] : []);
  const src = path ? urls.data?.[path] : undefined;

  async function setAvatar(mediaId: string | null) {
    const { error } = await supabase
      .from("players")
      .update({ avatar_media_id: mediaId })
      .eq("id", playerId);
    if (error) throw error;
    queryClient.invalidateQueries({ queryKey: ["player-portrait", playerId] });
  }

  async function upload(file: File) {
    setBusy(true);
    try {
      const media = await uploadMedia(eventId, file, "Warlord portrait");
      await setAvatar(media.id);
      queryClient.invalidateQueries({ queryKey: ["media", eventId] });
      toast.success("Portrait updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save that picture.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    try {
      await setAvatar(null);
      toast.success("Portrait reset — the player will be asked for a new one at next sign-in.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reset the portrait.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="size-12 shrink-0 overflow-hidden rounded-full border-2 border-border bg-muted">
        {src && <img src={src} alt={`${playerName}'s warlord`} className="size-full object-cover" />}
      </span>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      <Button
        variant="outline"
        size="icon"
        className="size-10"
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={`Upload portrait for ${playerName}`}
      >
        <Camera className="size-4" aria-hidden />
      </Button>
      {portrait.data?.avatar_media_id && (
        <Button
          variant="ghost"
          size="icon"
          className="size-10 text-destructive"
          disabled={busy}
          onClick={reset}
          aria-label={`Reset portrait for ${playerName}`}
        >
          <X className="size-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}
