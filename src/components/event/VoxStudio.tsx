import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AudioLines, Loader2, Play, Radio, Square } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MediaPicker } from "./MediaPicker";
import {
  MEDIA_BUCKET,
  isPlaceholder,
  uploadMedia,
  useEventMedia,
  useEventSenders,
  type MediaRow,
} from "./media";
import { EFFECTS, MOTIONS, clipFileName, type Effect, type Motion } from "./stillAnimation";
import { DEFAULT_VOICE_ID, VOICE_GROUPS, VOICE_PRESETS, voicePreset } from "./voicePresets";
import {
  drawVoxFrame,
  recordVoxVideo,
  speak,
  voxVideoSize,
  voxWav,
  type VoxAudio,
  type VoxLook,
  voxStatusLabel,
  type VoxStatus,
} from "./voxEngine";
import { envelope } from "./voxDsp";

/** Plays a VoxAudio once; returns a stop function. */
function play(audio: VoxAudio, onEnd: () => void) {
  const url = URL.createObjectURL(voxWav(audio));
  const element = new Audio(url);
  const finish = () => {
    URL.revokeObjectURL(url);
    onEnd();
  };
  element.onended = finish;
  element.onerror = finish;
  void element.play().catch(finish);
  return () => {
    element.pause();
    finish();
  };
}

/** Grouped voice dropdown with a "Hear it" sample button. */
export function VoicePicker({
  value,
  onChange,
  label = "Voice",
  allowNone = false,
  id,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  label?: string;
  allowNone?: boolean;
  id?: string;
}) {
  const [status, setStatus] = useState<VoxStatus | null>(null);
  const [playing, setPlaying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const preset = voicePreset(value);

  useEffect(() => () => stop.current?.(), []);

  async function sample() {
    if (playing) {
      stop.current?.();
      return;
    }
    if (!preset) return;
    try {
      const audio = await speak(preset.sample, preset, setStatus);
      setStatus(null);
      setPlaying(true);
      stop.current = play(audio, () => {
        setPlaying(false);
        stop.current = null;
      });
    } catch (error) {
      setStatus(null);
      toast.error(error instanceof Error ? error.message : "Could not play the sample.");
    }
  }

  return (
    <div className="space-y-2">
      <Label className="text-base" htmlFor={id}>
        {label}
      </Label>
      <div className="flex gap-2">
        <Select
          value={value ?? "none"}
          onValueChange={(next) => onChange(next === "none" ? null : next)}
        >
          <SelectTrigger id={id} className="!h-13 min-w-0 flex-1 text-lg" aria-label={label}>
            <SelectValue placeholder="Choose a voice" />
          </SelectTrigger>
          <SelectContent className="max-h-[min(420px,60dvh)]">
            {allowNone && (
              <SelectItem value="none" className="text-lg">
                No voice
              </SelectItem>
            )}
            {VOICE_GROUPS.map((group) => (
              <SelectGroup key={group}>
                <SelectLabel>{group}</SelectLabel>
                {VOICE_PRESETS.filter((entry) => entry.group === group).map((entry) => (
                  <SelectItem key={entry.id} value={entry.id} className="text-lg">
                    {entry.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          className="h-13 shrink-0 text-base"
          disabled={!preset || (status !== null && !playing)}
          onClick={() => void sample()}
          aria-label={playing ? "Stop sample" : `Hear ${preset?.name ?? "voice"}`}
        >
          {status ? (
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden />
          ) : playing ? (
            <Square className="mr-2 size-4" aria-hidden />
          ) : (
            <Play className="mr-2 size-4" aria-hidden />
          )}
          {playing ? "Stop" : "Hear it"}
        </Button>
      </div>
      {status && (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {voxStatusLabel(status)}
        </p>
      )}
    </div>
  );
}

async function loadPortrait(row: MediaRow | null) {
  if (!row?.storage_path) return null;
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(row.storage_path);
  if (error || !data) throw new Error("Could not load the portrait. Try again.");
  return createImageBitmap(data);
}

/** Opens the vox studio; optionally starts from a sender and script and hands back the saved file. */
export function VoxStudioButton({
  eventId,
  senderId,
  script,
  onSaved,
  label = "Create vox transmission",
  className,
}: {
  eventId: string;
  senderId?: string | undefined;
  script?: string | undefined;
  onSaved?: ((row: MediaRow) => void) | undefined;
  label?: string | undefined;
  className?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={className ?? "h-13 text-lg"}
        onClick={() => setOpen(true)}
      >
        <Radio className="mr-2 size-5 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </Button>
      {open && (
        <VoxStudio
          eventId={eventId}
          initialSenderId={senderId}
          initialScript={script}
          onSaved={onSaved}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

type Output = "video" | "audio";

function VoxStudio({
  eventId,
  initialSenderId,
  initialScript,
  onSaved,
  onClose,
}: {
  eventId: string;
  initialSenderId?: string | undefined;
  initialScript?: string | undefined;
  onSaved?: ((row: MediaRow) => void) | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const senders = useEventSenders(eventId);
  const media = useEventMedia(eventId);
  const canvas = useRef<HTMLCanvasElement>(null);

  const [senderId, setSenderId] = useState(initialSenderId ?? "");
  const sender = senders.data?.find((row) => row.id === senderId) ?? null;
  const [voiceId, setVoiceId] = useState<string | null>(DEFAULT_VOICE_ID);
  const [script, setScript] = useState(initialScript ?? "");
  const [output, setOutput] = useState<Output>("video");
  const [portraitId, setPortraitId] = useState<string | null>(null);
  const [motion, setMotion] = useState<Motion>("push");
  const [effects, setEffects] = useState<Effect[]>(["vignette"]);
  const [subtitles, setSubtitles] = useState(true);

  const [audio, setAudio] = useState<VoxAudio | null>(null);
  const [audioKey, setAudioKey] = useState("");
  const [status, setStatus] = useState<VoxStatus | null>(null);
  const [recording, setRecording] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const [portrait, setPortrait] = useState<ImageBitmap | null>(null);
  const busy = status !== null || recording !== null || saving;

  const images = useMemo(
    () =>
      (media.data ?? []).filter(
        (row) => !isPlaceholder(row) && (row.kind === "image" || row.kind === "gif"),
      ),
    [media.data],
  );
  const portraitRow = images.find((row) => row.id === portraitId) ?? null;
  const preset = voicePreset(voiceId);
  const currentKey = `${voiceId}|${script}`;
  const fresh = audio && audioKey === currentKey ? audio : null;

  // Picking a sender brings their voice and portrait with them.
  useEffect(() => {
    if (!sender) return;
    if (sender.voice_preset && voicePreset(sender.voice_preset)) setVoiceId(sender.voice_preset);
    if (sender.avatar_media_id) setPortraitId(sender.avatar_media_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sender?.id]);

  useEffect(() => () => stop.current?.(), []);

  // Decode the chosen portrait for the video.
  useEffect(() => {
    let cancelled = false;
    let bitmap: ImageBitmap | null = null;
    setPortrait(null);
    loadPortrait(portraitRow)
      .then((result) => {
        bitmap = result;
        if (cancelled) result?.close();
        else setPortrait(result);
      })
      .catch((error: Error) => !cancelled && toast.error(error.message));
    return () => {
      cancelled = true;
      bitmap?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portraitRow?.id]);

  const speaker = sender
    ? { name: sender.name, title: sender.title, accent: sender.accent_colour }
    : null;
  const look: VoxLook = { motion, effects, subtitles };

  // Still preview of the video's first line.
  useEffect(() => {
    if (output !== "video" || !canvas.current || recording !== null) return;
    const node = canvas.current;
    const size = voxVideoSize(portrait);
    node.width = size.width;
    node.height = size.height;
    const ctx = node.getContext("2d");
    if (!ctx) return;
    const sampleAudio: VoxAudio = fresh ?? {
      samples: new Float32Array(0),
      sampleRate: 24000,
      durationS: 6,
      cues: [
        {
          text: script.trim().split(/(?<=[.!?])\s/)[0] || "Subtitles appear here.",
          start: 0,
          end: 6,
        },
      ],
    };
    const levels = fresh ? envelope(fresh.samples, fresh.sampleRate, 30) : new Float32Array([0.6]);
    const t = fresh?.cues[0] ? fresh.cues[0].start + 0.2 : 3.5;
    drawVoxFrame(ctx, portrait, sampleAudio, levels, speaker, look, t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [output, portrait, fresh, script, sender, motion, effects, subtitles, recording]);

  async function generate() {
    if (!preset) {
      toast.error("Choose a voice.");
      return null;
    }
    try {
      const result = await speak(script, preset, setStatus);
      setAudio(result);
      setAudioKey(currentKey);
      return result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the voice.");
      return null;
    } finally {
      setStatus(null);
    }
  }

  async function listen() {
    if (playing) {
      stop.current?.();
      return;
    }
    const result = fresh ?? (await generate());
    if (!result) return;
    setPlaying(true);
    stop.current = play(result, () => {
      setPlaying(false);
      stop.current = null;
    });
  }

  async function save() {
    stop.current?.();
    const result = fresh ?? (await generate());
    if (!result) return;
    const who = sender?.name ?? preset?.name ?? "vox";
    const transcript = result.cues.map((cue) => cue.text).join(" ");
    try {
      let file: File;
      if (output === "video") {
        if (!canvas.current) return;
        setRecording(0);
        const clip = await recordVoxVideo(
          canvas.current,
          portrait,
          result,
          speaker,
          look,
          setRecording,
        );
        setRecording(null);
        file = new File(
          [clip.blob],
          clipFileName(`${who} vox`, clip.extension).replace("-animated", ""),
          {
            type: clip.fileType,
          },
        );
      } else {
        file = new File(
          [voxWav(result)],
          clipFileName(`${who} vox`, "wav").replace("-animated", ""),
          {
            type: "audio/wav",
          },
        );
      }
      setSaving(true);
      const row = await uploadMedia(eventId, file, transcript.slice(0, 1000));
      const opening = transcript.length > 70 ? `${transcript.slice(0, 67)}…` : transcript;
      const caption = `Vox — ${who}: “${opening}”`;
      await supabase.from("media").update({ caption }).eq("id", row.id);
      await queryClient.invalidateQueries({ queryKey: ["media", eventId] });
      toast.success(
        output === "video"
          ? "Vox video saved to the media library."
          : "Vox audio saved to the media library.",
      );
      onSaved?.({ ...row, caption });
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the transmission.");
    } finally {
      setRecording(null);
      setSaving(false);
    }
  }

  const toggleEffect = (effect: Effect, on: boolean) =>
    setEffects((current) =>
      on ? [...current, effect] : current.filter((entry) => entry !== effect),
    );

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Vox transmission</DialogTitle>
          <DialogDescription>
            Write the lines, pick a voice, and save it as audio or as a video with a portrait,
            subtitles and a waveform. Voices are generated free in your browser.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-base">From (optional)</Label>
            <Select
              value={senderId || "none"}
              onValueChange={(next) => setSenderId(next === "none" ? "" : next)}
              disabled={busy}
            >
              <SelectTrigger className="!h-13 text-lg" aria-label="Vox sender">
                <SelectValue placeholder="No sender" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none" className="text-lg">
                  No sender
                </SelectItem>
                {senders.data?.map((row) => (
                  <SelectItem key={row.id} value={row.id} className="text-lg">
                    {row.name}
                    {row.title ? ` — ${row.title}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <VoicePicker id="vox-voice" value={voiceId} onChange={setVoiceId} />
        </div>

        <div className="space-y-2">
          <Label className="text-base" htmlFor="vox-script">
            Script
          </Label>
          <Textarea
            id="vox-script"
            className="min-h-32 text-lg"
            maxLength={3000}
            disabled={busy}
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder={preset?.sample ?? "What do they say?"}
          />
          <p className="text-sm text-muted-foreground">
            Tip: write words as they sound. “WAAAGH” and “Emperor” work; unusual names may need
            spelling out phonetically.
          </p>
        </div>

        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-base font-medium">Save as</legend>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={output === "video" ? "secondary" : "outline"}
              aria-pressed={output === "video"}
              className="min-h-11"
              onClick={() => setOutput("video")}
            >
              Video with portrait
            </Button>
            <Button
              type="button"
              variant={output === "audio" ? "secondary" : "outline"}
              aria-pressed={output === "audio"}
              className="min-h-11"
              onClick={() => setOutput("audio")}
            >
              Audio only
            </Button>
          </div>
        </fieldset>

        {output === "video" && (
          <div className="space-y-4">
            <MediaPicker
              media={images}
              value={portraitRow}
              onChange={(row) => setPortraitId(row?.id ?? null)}
              label="Portrait"
              placeholder="No portrait (plain vox screen)"
              allowNone
            />
            <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-black">
              <canvas
                ref={canvas}
                className="max-h-full max-w-full"
                aria-label="Vox video preview"
              />
            </div>
            <fieldset className="space-y-2" disabled={busy}>
              <legend className="text-base font-medium">Camera</legend>
              <div className="flex flex-wrap gap-2">
                {MOTIONS.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant={motion === option.value ? "secondary" : "outline"}
                    aria-pressed={motion === option.value}
                    className="min-h-11"
                    onClick={() => setMotion(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2" disabled={busy}>
              <legend className="text-base font-medium">Atmosphere</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {EFFECTS.map((option) => (
                  <label key={option.value} className="flex min-h-11 items-center gap-2 text-base">
                    <Checkbox
                      checked={effects.includes(option.value)}
                      disabled={busy}
                      onCheckedChange={(checked) => toggleEffect(option.value, checked === true)}
                    />
                    {option.label}
                  </label>
                ))}
                <label className="flex min-h-11 items-center gap-2 text-base">
                  <Checkbox
                    checked={subtitles}
                    disabled={busy}
                    onCheckedChange={(checked) => setSubtitles(checked === true)}
                  />
                  Subtitles
                </label>
              </div>
            </fieldset>
          </div>
        )}

        {(status || recording !== null || saving) && (
          <p role="status" aria-live="polite" className="text-base text-muted-foreground">
            {status
              ? voxStatusLabel(status)
              : recording !== null
                ? `Recording ${Math.round(recording * 100)}% — it plays aloud while recording; keep this tab open and visible.`
                : "Saving to the library…"}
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
            variant="outline"
            className="min-h-12 text-base"
            disabled={busy || !script.trim()}
            onClick={() => void listen()}
          >
            {playing ? (
              <Square className="mr-2 size-5" aria-hidden />
            ) : (
              <Play className="mr-2 size-5" aria-hidden />
            )}
            {playing ? "Stop" : "Listen"}
          </Button>
          <Button
            type="button"
            className="min-h-12 text-base"
            disabled={busy || !script.trim()}
            onClick={() => void save()}
          >
            <AudioLines className="mr-2 size-5" aria-hidden />
            {recording !== null
              ? "Recording…"
              : saving
                ? "Saving…"
                : output === "video"
                  ? "Save video"
                  : "Save audio"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
