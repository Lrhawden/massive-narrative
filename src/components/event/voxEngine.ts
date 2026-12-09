/**
 * Browser side of vox transmissions: speech from the free, open-source Kokoro
 * model (run in a background worker, downloaded once and cached by the
 * browser), the 40k effects chain, and recording a portrait video with the
 * voice, subtitles and a waveform.
 */
import { envelope, encodeWav, processVoice } from "./voxDsp";
import { modelSpeed, splitScript, type VoicePreset } from "./voicePresets";
import {
  drawFrame,
  outputSize,
  pickRecorderType,
  type AnimateSettings,
  type FrameSource,
} from "./stillAnimation";

const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
/** Silence between spoken lines, in model time. */
const LINE_GAP_S = 0.28;
const FPS = 30;

export type VoxStatus =
  | { phase: "loading"; fraction: number | null }
  | { phase: "speaking"; line: number; total: number }
  | { phase: "effects" };

export function voxStatusLabel(status: VoxStatus | null) {
  if (!status) return "";
  if (status.phase === "loading") {
    return status.fraction === null
      ? "Starting the voice engine… (first time downloads about 90 MB, then it's cached)"
      : `Downloading the voice engine… ${Math.round(status.fraction * 100)}% (first time only)`;
  }
  if (status.phase === "speaking") return `Speaking line ${status.line} of ${status.total}…`;
  return "Applying vox effects…";
}

export type VoxCue = { text: string; start: number; end: number };

export type VoxAudio = {
  samples: Float32Array;
  sampleRate: number;
  cues: VoxCue[];
  durationS: number;
};

type WorkerReply =
  | { id: number; type: "audio"; audio: Float32Array; sampleRate: number }
  | { id: number; type: "ready" }
  | { id: number; type: "error"; message: string }
  | { type: "progress"; file: string; loaded: number; total: number };

const WORKER_SOURCE = `
import { KokoroTTS } from "${KOKORO_URL}";
let loading = null;
function load() {
  if (!loading) {
    loading = KokoroTTS.from_pretrained("${MODEL_ID}", {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p) => {
        if (p && p.status === "progress") postMessage({ type: "progress", file: p.file, loaded: p.loaded || 0, total: p.total || 0 });
      },
    }).catch((error) => { loading = null; throw error; });
  }
  return loading;
}
onmessage = async (event) => {
  const { id, text, voice, speed } = event.data;
  try {
    const tts = await load();
    if (text == null) { postMessage({ id, type: "ready" }); return; }
    const out = await tts.generate(text, { voice, speed });
    const audio = out.audio;
    postMessage({ id, type: "audio", audio, sampleRate: out.sampling_rate }, [audio.buffer]);
  } catch (error) {
    postMessage({ id, type: "error", message: String((error && error.message) || error) });
  }
};
`;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  { resolve: (reply: WorkerReply) => void; reject: (error: Error) => void }
>();
const downloads = new Map<string, { loaded: number; total: number }>();
const progressListeners = new Set<(fraction: number | null) => void>();
let ready = false;

function engine() {
  if (worker) return worker;
  const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }));
  worker = new Worker(url, { type: "module" });
  worker.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    if (reply.type === "progress") {
      downloads.set(reply.file, { loaded: reply.loaded, total: reply.total });
      let loaded = 0;
      let total = 0;
      for (const entry of downloads.values()) {
        loaded += entry.loaded;
        total += entry.total;
      }
      const fraction = total > 0 ? Math.min(1, loaded / total) : null;
      progressListeners.forEach((listener) => listener(fraction));
      return;
    }
    const waiter = pending.get(reply.id);
    if (!waiter) return;
    pending.delete(reply.id);
    if (reply.type === "error") waiter.reject(new Error(friendlyError(reply.message)));
    else waiter.resolve(reply);
  };
  worker.onerror = () => {
    const error = new Error(friendlyError("worker failed to start"));
    pending.forEach((waiter) => waiter.reject(error));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

function friendlyError(message: string) {
  if (/fetch|network|import|load|worker/i.test(message)) {
    return "Couldn't load the voice engine. Check your internet connection and try again (it downloads about 90 MB the first time).";
  }
  return `The voice engine failed: ${message}`;
}

function ask(message: { text: string | null; voice?: string; speed?: number }) {
  const id = nextId++;
  return new Promise<WorkerReply>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    engine().postMessage({ id, ...message });
  });
}

/** Loads the voice model (first time only), reporting download progress. */
async function ensureLoaded(onStatus?: (status: VoxStatus) => void) {
  if (ready) return;
  const listener = (fraction: number | null) => onStatus?.({ phase: "loading", fraction });
  progressListeners.add(listener);
  onStatus?.({ phase: "loading", fraction: null });
  try {
    await ask({ text: null });
    ready = true;
  } finally {
    progressListeners.delete(listener);
  }
}

/** Speaks a script in a preset's voice and applies its effects. */
export async function speak(
  script: string,
  preset: VoicePreset,
  onStatus?: (status: VoxStatus) => void,
): Promise<VoxAudio> {
  const lines = splitScript(script);
  if (lines.length === 0) throw new Error("Write something for them to say.");
  await ensureLoaded(onStatus);

  const parts: Float32Array[] = [];
  const rawCues: VoxCue[] = [];
  let sampleRate = 24000;
  let cursor = 0;
  for (const [index, line] of lines.entries()) {
    onStatus?.({ phase: "speaking", line: index + 1, total: lines.length });
    const reply = await ask({ text: line, voice: preset.voice, speed: modelSpeed(preset.fx) });
    if (reply.type !== "audio") throw new Error("The voice engine returned no audio.");
    sampleRate = reply.sampleRate;
    const gap = index === 0 ? 0 : Math.round(LINE_GAP_S * sampleRate);
    if (gap) parts.push(new Float32Array(gap));
    cursor += gap;
    rawCues.push({
      text: line,
      start: cursor / sampleRate,
      end: (cursor + reply.audio.length) / sampleRate,
    });
    parts.push(reply.audio);
    cursor += reply.audio.length;
  }
  const raw = new Float32Array(cursor);
  let offset = 0;
  for (const part of parts) {
    raw.set(part, offset);
    offset += part.length;
  }

  onStatus?.({ phase: "effects" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { samples, timeScale, leadS } = processVoice(raw, sampleRate, preset.fx);
  const cues = rawCues.map((cue) => ({
    text: cue.text,
    start: leadS + cue.start * timeScale,
    end: leadS + cue.end * timeScale,
  }));
  return { samples, sampleRate, cues, durationS: samples.length / sampleRate };
}

export function voxWav(audio: VoxAudio) {
  return new Blob([encodeWav(audio.samples, audio.sampleRate)], { type: "audio/wav" });
}

const AV_RECORDER_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export type VoxSpeaker = { name: string; title: string | null; accent: string };

export type VoxLook = {
  motion: AnimateSettings["motion"];
  effects: AnimateSettings["effects"];
  subtitles: boolean;
};

/** Canvas size for a vox video: the portrait's shape, or widescreen without one. */
export function voxVideoSize(portrait: FrameSource | null) {
  return portrait ? outputSize(portrait.width, portrait.height) : { width: 1280, height: 720 };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && ctx.measureText(next).width > width) {
      lines.push(current);
      current = word;
    } else current = next;
  }
  if (current) lines.push(current);
  return lines;
}

/** One frame of a vox video at time t (seconds). */
export function drawVoxFrame(
  ctx: CanvasRenderingContext2D,
  portrait: FrameSource | null,
  audio: VoxAudio,
  levels: Float32Array,
  speaker: VoxSpeaker | null,
  look: VoxLook,
  t: number,
) {
  const { width: w, height: h } = ctx.canvas;
  const unit = Math.min(w, h) / 720;
  const accent = /^#[0-9a-f]{6}$/i.test(speaker?.accent ?? "") ? speaker!.accent : "#c9a227";
  const settings: AnimateSettings = {
    motion: look.motion,
    effects: look.effects,
    durationS: Math.max(1, audio.durationS),
    title: "",
  };
  if (portrait) {
    drawFrame(ctx, portrait, settings, t);
  } else {
    ctx.fillStyle = "#07080a";
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(
      w / 2,
      h * 0.45,
      0,
      w / 2,
      h * 0.45,
      Math.max(w, h) * 0.6,
    );
    glow.addColorStop(0, `${accent}40`);
    glow.addColorStop(1, "#00000000");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    for (let y = 0; y < h; y += Math.max(2, Math.round(3 * unit))) ctx.fillRect(0, y, w, 1);
  }

  ctx.save();
  // Blinking transmission header.
  const blink = Math.floor(t * 2) % 2 === 0 || t > 3;
  if (blink) {
    ctx.font = `700 ${Math.round(22 * unit)}px Barlow, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = accent;
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = 8 * unit;
    ctx.fillText("+++ INCOMING VOX TRANSMISSION +++", 28 * unit, 24 * unit);
    ctx.shadowBlur = 0;
  }

  // Lower band: speaker plate and waveform.
  const bandH = 96 * unit;
  const bandY = h - bandH - 20 * unit;
  ctx.fillStyle = "rgba(5,6,8,0.72)";
  ctx.fillRect(20 * unit, bandY, w - 40 * unit, bandH);
  ctx.fillStyle = accent;
  ctx.fillRect(20 * unit, bandY, 6 * unit, bandH);

  const frame = Math.floor(t * FPS);
  const bars = 28;
  const barW = 7 * unit;
  const gap = 4 * unit;
  const waveW = bars * (barW + gap);
  const waveX = w - 40 * unit - waveW;
  for (let i = 0; i < bars; i++) {
    const level = levels[Math.max(0, frame - Math.abs(i - bars / 2))] ?? 0;
    const wobble = 0.55 + 0.45 * Math.sin(i * 1.7 + t * 9);
    const barH = Math.max(3 * unit, level * wobble * (bandH - 28 * unit));
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(waveX + i * (barW + gap), bandY + bandH / 2 - barH / 2, barW, barH);
  }
  ctx.globalAlpha = 1;

  if (speaker) {
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#f0e1be";
    ctx.font = `700 ${Math.round(34 * unit)}px Cinzel, "Times New Roman", serif`;
    ctx.fillText(speaker.name.toUpperCase(), 44 * unit, bandY + bandH * 0.52, waveX - 64 * unit);
    if (speaker.title) {
      ctx.fillStyle = accent;
      ctx.font = `600 ${Math.round(20 * unit)}px Barlow, sans-serif`;
      ctx.fillText(speaker.title.toUpperCase(), 44 * unit, bandY + bandH * 0.8, waveX - 64 * unit);
    }
  }

  // Subtitles for the line being spoken.
  if (look.subtitles) {
    const cue = audio.cues.find((entry) => t >= entry.start - 0.05 && t <= entry.end + 0.35);
    if (cue) {
      ctx.font = `600 ${Math.round(30 * unit)}px Barlow, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      const lines = wrap(ctx, cue.text, w * 0.84).slice(-3);
      const lineH = 38 * unit;
      let y = bandY - 18 * unit - (lines.length - 1) * lineH;
      for (const line of lines) {
        ctx.lineWidth = 6 * unit;
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.strokeText(line, w / 2, y);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, w / 2, y);
        y += lineH;
      }
    }
  }
  ctx.restore();
}

/**
 * Records the vox video in real time (it plays aloud while recording).
 * Keep the tab visible until it finishes.
 */
export async function recordVoxVideo(
  canvas: HTMLCanvasElement,
  portrait: FrameSource | null,
  audio: VoxAudio,
  speaker: VoxSpeaker | null,
  look: VoxLook,
  onProgress?: (fraction: number) => void,
) {
  const format = pickRecorderType((type) => MediaRecorder.isTypeSupported(type), AV_RECORDER_TYPES);
  if (!format || typeof canvas.captureStream !== "function") {
    throw new Error(
      "This browser can't record video. Try Chrome, Edge, Safari or Firefox on a computer.",
    );
  }
  if (document.fonts) {
    await Promise.all([
      document.fonts.load("700 32px Cinzel"),
      document.fonts.load("600 32px Barlow"),
    ]).catch(() => undefined);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not start the renderer.");
  const size = voxVideoSize(portrait);
  canvas.width = size.width;
  canvas.height = size.height;
  const levels = envelope(audio.samples, audio.sampleRate, FPS);
  drawVoxFrame(ctx, portrait, audio, levels, speaker, look, 0);

  const ac = new AudioContext();
  const buffer = ac.createBuffer(1, audio.samples.length, audio.sampleRate);
  buffer.copyToChannel(audio.samples as Float32Array<ArrayBuffer>, 0);
  const source = ac.createBufferSource();
  source.buffer = buffer;
  const destination = ac.createMediaStreamDestination();
  source.connect(destination);
  source.connect(ac.destination);

  const stream = new MediaStream([
    ...canvas.captureStream(FPS).getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);
  const recorder = new MediaRecorder(stream, {
    mimeType: format.recorderType,
    videoBitsPerSecond: 6_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error("Recording failed. Try again."));
  });

  await ac.resume();
  recorder.start(250);
  const startAt = ac.currentTime + 0.1;
  source.start(startAt);
  const total = audio.durationS + 0.4;
  try {
    await new Promise<void>((resolve) => {
      const tick = () => {
        const t = Math.max(0, ac.currentTime - startAt);
        drawVoxFrame(ctx, portrait, audio, levels, speaker, look, Math.min(t, audio.durationS));
        onProgress?.(Math.min(1, t / total));
        if (t >= total) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    await stopped;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    void ac.close();
  }
  return { blob: new Blob(chunks, { type: format.fileType }), ...format };
}
