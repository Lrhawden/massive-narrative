import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Clapperboard } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MEDIA_BUCKET, uploadMedia, type MediaRow } from "./media";
import { mediaLabel } from "./mediaChoices";
import {
  DEFAULT_SETTINGS,
  DURATIONS,
  EFFECTS,
  MOTIONS,
  clipFileName,
  drawFrame,
  outputSize,
  recordClip,
  type AnimateSettings,
  type Effect,
} from "./stillAnimation";

/** Button + dialog that turns a library still into a short animated clip saved back to the library. */
export function AnimateStillButton({ row, compact }: { row: MediaRow; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={compact ? "size-12 shrink-0 px-0" : "h-12 shrink-0 text-base"}
        aria-label="Animate this still"
        title="Animate this still"
        onClick={() => setOpen(true)}
      >
        <Clapperboard className={`size-5 ${compact ? "" : "mr-2"}`} aria-hidden />
        {!compact && "Animate"}
      </Button>
      {open && <AnimateStillDialog row={row} onClose={() => setOpen(false)} />}
    </>
  );
}

function AnimateStillDialog({ row, onClose }: { row: MediaRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AnimateSettings>(DEFAULT_SETTINGS);
  const [progress, setProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = progress !== null || saving;

  // Fetch the original through storage (not a signed URL) so the canvas stays recordable.
  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | null = null;
    (async () => {
      if (!row.storage_path) throw new Error("This item has no file yet.");
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(row.storage_path);
      if (error || !data) throw new Error("Could not load the image. Try again.");
      bitmap = await createImageBitmap(data);
      if (cancelled) bitmap.close();
      else setImage(bitmap);
    })().catch((error: Error) => !cancelled && setLoadError(error.message));
    return () => {
      cancelled = true;
      bitmap?.close();
    };
  }, [row.storage_path]);

  // Size the canvas to the clip once the image is known.
  useEffect(() => {
    if (!image || !canvas.current) return;
    const size = outputSize(image.width, image.height);
    canvas.current.width = size.width;
    canvas.current.height = size.height;
  }, [image]);

  // Looping live preview; paused while a clip is being recorded.
  useEffect(() => {
    if (!image || !canvas.current || busy) return;
    const ctx = canvas.current.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    const start = performance.now();
    const tick = () => {
      const t = ((performance.now() - start) / 1000) % settings.durationS;
      drawFrame(ctx, image, settings, t);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [image, settings, busy]);

  const toggleEffect = (effect: Effect, on: boolean) =>
    setSettings((current) => ({
      ...current,
      effects: on
        ? [...current.effects, effect]
        : current.effects.filter((entry) => entry !== effect),
    }));

  async function createClip() {
    if (!image || !canvas.current || busy) return;
    setProgress(0);
    try {
      const clip = await recordClip(canvas.current, image, settings, setProgress);
      setProgress(null);
      setSaving(true);
      const file = new File([clip.blob], clipFileName(mediaLabel(row), clip.extension), {
        type: clip.fileType,
      });
      const saved = await uploadMedia(row.event_id, file, row.alt_text ?? undefined);
      const label = row.caption?.trim() || row.ref?.trim() || null;
      const caption = settings.title.trim() || (label ? `${label} (animated)` : null);
      if (caption) await supabase.from("media").update({ caption }).eq("id", saved.id);
      await queryClient.invalidateQueries({ queryKey: ["media", row.event_id] });
      toast.success("Animated clip added to the media library.");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the clip.");
    } finally {
      setProgress(null);
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Animate this still</DialogTitle>
          <DialogDescription>
            Adds camera motion and atmosphere, then saves a new video clip to the library. The
            original image is not changed.
          </DialogDescription>
        </DialogHeader>

        <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-black">
          {loadError ? (
            <p className="p-4 text-base text-destructive">{loadError}</p>
          ) : !image ? (
            <p className="text-base text-muted-foreground">Loading image…</p>
          ) : null}
          <canvas
            ref={canvas}
            className={image ? "max-h-full max-w-full" : "hidden"}
            aria-label="Animated preview"
          />
        </div>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-base font-medium">Camera</legend>
          <div className="flex flex-wrap gap-2">
            {MOTIONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant={settings.motion === option.value ? "secondary" : "outline"}
                aria-pressed={settings.motion === option.value}
                className="min-h-11"
                onClick={() => setSettings((current) => ({ ...current, motion: option.value }))}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-base font-medium">Atmosphere</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EFFECTS.map((option) => (
              <label key={option.value} className="flex min-h-11 items-center gap-2 text-base">
                <Checkbox
                  checked={settings.effects.includes(option.value)}
                  disabled={busy}
                  onCheckedChange={(checked) => toggleEffect(option.value, checked === true)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="text-base font-medium">Length</legend>
            <div className="flex gap-2">
              {DURATIONS.map((seconds) => (
                <Button
                  key={seconds}
                  type="button"
                  variant={settings.durationS === seconds ? "secondary" : "outline"}
                  aria-pressed={settings.durationS === seconds}
                  className="min-h-11"
                  onClick={() => setSettings((current) => ({ ...current, durationS: seconds }))}
                >
                  {seconds}s
                </Button>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label className="text-base" htmlFor={`animate-title-${row.id}`}>
              Title text (optional)
            </Label>
            <Input
              id={`animate-title-${row.id}`}
              className="h-11 text-base"
              maxLength={60}
              placeholder="e.g. The Siege Begins"
              disabled={busy}
              value={settings.title}
              onChange={(e) => setSettings((current) => ({ ...current, title: e.target.value }))}
            />
          </div>
        </div>

        {progress !== null && (
          <p role="status" aria-live="polite" className="text-base text-muted-foreground">
            Recording {Math.round(progress * 100)}% — keep this tab open and visible.
          </p>
        )}
        {saving && (
          <p role="status" aria-live="polite" className="text-base text-muted-foreground">
            Saving to the library…
          </p>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="ghost"
            className="min-h-12"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-12 text-base"
            disabled={!image || busy}
            onClick={() => void createClip()}
          >
            <Clapperboard className="mr-2 size-5" aria-hidden />
            {progress !== null
              ? "Recording…"
              : saving
                ? "Saving…"
                : `Create ${settings.durationS}s clip`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
