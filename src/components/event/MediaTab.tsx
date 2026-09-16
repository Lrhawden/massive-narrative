import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Trash2, Upload } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaAttachments } from "./MediaAttachments";
import {
  attachFileToMedia,
  canPlayMime,
  deleteMedia,
  fixContentType,
  isPlaceholder,
  needsContentTypeFix,
  uploadMedia,
  useEventMedia,
  type MediaRow,
} from "./media";

export function MediaTab({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const media = useEventMedia(eventId);
  const fileInput = useRef<HTMLInputElement>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["media", eventId] });

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      for (const file of files) await uploadMedia(eventId, file);
    },
    onSuccess: () => {
      toast.success("Media uploaded.");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (row: MediaRow) => deleteMedia(row),
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <div className="panel p-5">
        <h2 className="text-xl text-foreground">Media library</h2>
        <p className="mt-1 text-base text-muted-foreground">
          Stills, gifs, video and vox recordings you can attach to dispatches.
        </p>
        <Button
          className="mt-4 h-13 w-full text-lg sm:w-auto"
          disabled={upload.isPending}
          onClick={() => fileInput.current?.click()}
        >
          <Upload className="mr-2 size-5" aria-hidden />
          {upload.isPending ? "Uploading…" : "Upload files"}
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) upload.mutate(files);
            e.target.value = "";
          }}
        />
      </div>

      <ul className="space-y-4">
        {(media.data?.length ?? 0) === 0 && (
          <li className="text-lg text-muted-foreground">Nothing uploaded yet.</li>
        )}
        {[...(media.data ?? [])]
          .sort((a, b) => Number(isPlaceholder(b)) - Number(isPlaceholder(a)))
          .map((row) => (
            <MediaCard key={row.id} row={row} onRemove={() => remove.mutate(row)} />
          ))}
      </ul>
    </div>
  );
}

function MediaCard({ row, onRemove }: { row: MediaRow; onRemove: () => void }) {
  const queryClient = useQueryClient();
  const [caption, setCaption] = useState(row.caption ?? "");
  const [alt, setAlt] = useState(row.alt_text ?? "");
  const attachInput = useRef<HTMLInputElement>(null);
  const placeholder = isPlaceholder(row);
  const playable = row.kind === "video" || row.kind === "audio" ? canPlayMime(row.mime_type) : null;
  const needsFix = needsContentTypeFix(row);

  const attach = useMutation({
    mutationFn: (file: File) => attachFileToMedia(row, file),
    onSuccess: () => {
      toast.success("File attached.");
      queryClient.invalidateQueries({ queryKey: ["media", row.event_id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });


  const fix = useMutation({
    mutationFn: () => fixContentType(row),
    onSuccess: (mime) => {
      toast.success(`Content type set to ${mime}.`);
      queryClient.invalidateQueries({ queryKey: ["media", row.event_id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("media")
        .update({ caption: caption.trim() || null, alt_text: alt.trim() || null })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Media details saved.");
      queryClient.invalidateQueries({ queryKey: ["media", row.event_id] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <li className="panel p-5">
      <p className="text-gothic text-sm text-accent capitalize">
        {row.kind}
        {row.ref ? ` · ${row.ref}` : ""}
        {row.width && row.height ? ` · ${row.width}×${row.height}` : ""}
        {row.duration_ms ? ` · ${Math.round(row.duration_ms / 1000)}s` : ""}
        {placeholder ? " · awaiting file" : ""}
      </p>
      {!placeholder && (row.kind === "video" || row.kind === "audio") && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-base text-muted-foreground">
          <span>{row.mime_type ?? "type unknown"}</span>
          <span
            className={`rounded px-2 py-0.5 text-sm ${
              playable ? "bg-accent/20 text-accent" : "bg-destructive/20 text-destructive"
            }`}
          >
            {playable ? "playable" : "not playable"}
          </span>
        </p>
      )}
      {needsFix && (
        <div className="mt-3">
          <Button
            variant="outline"
            className="h-12 w-full text-base sm:w-auto"
            disabled={fix.isPending}
            onClick={() => fix.mutate()}
          >
            {fix.isPending ? "Fixing…" : "Fix content type"}
          </Button>
        </div>
      )}
      <MediaAttachments items={[{ ...row, caption: null }]} />
      {placeholder && (
        <>
          <Button
            className="mt-4 h-12 w-full text-base sm:w-auto"
            disabled={attach.isPending}
            onClick={() => attachInput.current?.click()}
          >
            <Upload className="mr-2 size-5" aria-hidden />
            {attach.isPending ? "Uploading…" : "Upload file"}
          </Button>
          <input
            ref={attachInput}
            type="file"
            accept="image/*,video/*,audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) attach.mutate(file);
            }}
          />
        </>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`cap-${row.id}`}>
            Caption
          </Label>
          <Input
            id={`cap-${row.id}`}
            className="h-13 text-lg"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-base" htmlFor={`alt-${row.id}`}>
            Alt text
          </Label>
          <Input
            id={`alt-${row.id}`}
            className="h-13 text-lg"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
          />
        </div>
      </div>
      <div className="mt-4 flex gap-3">
        <Button className="h-12 flex-1 text-base" onClick={() => save.mutate()}>
          Save details
        </Button>
        <Button variant="ghost" className="h-12 text-destructive" onClick={onRemove}>
          <Trash2 className="mr-2 size-5" aria-hidden /> Delete
        </Button>
      </div>
    </li>
  );
}
