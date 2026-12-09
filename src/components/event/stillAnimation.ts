/**
 * Turns a still image into a short video clip entirely in the browser:
 * camera motion (push, pull, pan) plus atmospheric overlays, drawn to a
 * canvas and recorded with MediaRecorder. Free, no external service.
 *
 * Every random choice is seeded, so the live preview and the recorded clip
 * show the same embers, fog and glitches.
 */

export type Motion = "still" | "push" | "pull" | "pan-left" | "pan-right" | "rise";
export type Effect = "embers" | "fog" | "flicker" | "scanlines" | "glitch" | "vignette";

export type AnimateSettings = {
  motion: Motion;
  effects: Effect[];
  durationS: number;
  title: string;
};

export const MOTIONS: { value: Motion; label: string }[] = [
  { value: "push", label: "Slow push in" },
  { value: "pull", label: "Pull back" },
  { value: "pan-left", label: "Pan left" },
  { value: "pan-right", label: "Pan right" },
  { value: "rise", label: "Tilt up" },
  { value: "still", label: "Hold still" },
];

export const EFFECTS: { value: Effect; label: string }[] = [
  { value: "embers", label: "Embers" },
  { value: "fog", label: "Drifting fog" },
  { value: "flicker", label: "Flicker" },
  { value: "scanlines", label: "Scanlines" },
  { value: "glitch", label: "Glitch" },
  { value: "vignette", label: "Vignette" },
];

export const DURATIONS = [4, 6, 8, 10];

export const DEFAULT_SETTINGS: AnimateSettings = {
  motion: "push",
  effects: ["embers", "vignette"],
  durationS: 6,
  title: "",
};

const MAX_EDGE = 1280;
const FPS = 30;

/** Smooth start and stop so moves feel like a camera operator, not a slide. */
export function ease(p: number) {
  const x = Math.min(1, Math.max(0, p));
  return x * x * (3 - 2 * x);
}

/**
 * Camera at progress p (0..1). zoom ≥ 1 multiplies the cover-fit size;
 * panX/panY in -1..1 choose which part of the overflow is shown
 * (-1 = left/top edge, 1 = right/bottom edge).
 */
export function cameraAt(motion: Motion, p: number) {
  const e = ease(p);
  const lerp = (a: number, b: number) => a + (b - a) * e;
  switch (motion) {
    case "push":
      return { zoom: lerp(1, 1.2), panX: 0, panY: 0 };
    case "pull":
      return { zoom: lerp(1.2, 1), panX: 0, panY: 0 };
    case "pan-left":
      return { zoom: 1.18, panX: lerp(1, -1), panY: 0 };
    case "pan-right":
      return { zoom: 1.18, panX: lerp(-1, 1), panY: 0 };
    case "rise":
      return { zoom: 1.18, panX: 0, panY: lerp(1, -1) };
    default:
      return { zoom: 1.04, panX: 0, panY: 0 };
  }
}

/** Where to draw an iw×ih image so it covers a w×h frame with the given camera. */
export function coverRect(
  iw: number,
  ih: number,
  w: number,
  h: number,
  cam: ReturnType<typeof cameraAt>,
) {
  const scale = Math.max(w / iw, h / ih) * cam.zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const ox = dw - w;
  const oy = dh - h;
  return { x: (-ox * (cam.panX + 1)) / 2, y: (-oy * (cam.panY + 1)) / 2, w: dw, h: dh };
}

/** Clip size: the image's own shape, longest edge at most 1280, even numbers (encoders require it). */
export function outputSize(iw: number, ih: number, maxEdge = MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(iw, ih, 1));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(iw), height: even(ih) };
}

const RECORDER_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

/**
 * Prefer MP4 (plays on iPhones, iPads and most TVs); fall back to WebM.
 * Returns null when this browser cannot record video at all.
 */
export function pickRecorderType(
  isSupported: (type: string) => boolean,
  types: string[] = RECORDER_TYPES,
) {
  const recorderType = types.find((type) => isSupported(type));
  if (!recorderType) return null;
  const fileType = recorderType.split(";")[0] ?? recorderType;
  return { recorderType, fileType, extension: fileType === "video/mp4" ? "mp4" : "webm" };
}

/** Name for the saved clip, based on the source file's label. */
export function clipFileName(label: string, extension: string) {
  const base = label
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${base || "still"}-animated.${extension}`;
}

/** Small deterministic PRNG so preview and recording match frame for frame. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One-off random value for a given integer bucket (e.g. a frame or a tenth of a second). */
function hash(n: number, salt = 0) {
  return seeded(n * 7919 + salt * 104729 + 1)();
}

type Ember = {
  x: number;
  speed: number;
  size: number;
  phase: number;
  sway: number;
  offset: number;
};
type FogBank = { y: number; radius: number; speed: number; offset: number; alpha: number };

function makeEmbers(count: number): Ember[] {
  const rand = seeded(42);
  return Array.from({ length: count }, () => ({
    x: rand(),
    speed: 0.08 + rand() * 0.18,
    size: 0.6 + rand() * 1.8,
    phase: rand() * Math.PI * 2,
    sway: 0.005 + rand() * 0.02,
    offset: rand(),
  }));
}

function makeFog(count: number): FogBank[] {
  const rand = seeded(7);
  return Array.from({ length: count }, () => ({
    y: 0.35 + rand() * 0.65,
    radius: 0.35 + rand() * 0.45,
    speed: 0.01 + rand() * 0.03,
    offset: rand(),
    alpha: 0.06 + rand() * 0.08,
  }));
}

const EMBERS = makeEmbers(70);
const FOG = makeFog(6);

export type FrameSource = CanvasImageSource & { width: number; height: number };

/** Draws one frame of the clip at time t (seconds). */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  image: FrameSource,
  settings: AnimateSettings,
  t: number,
) {
  const { width: w, height: h } = ctx.canvas;
  const duration = Math.max(0.1, settings.durationS);
  const p = Math.min(1, t / duration);
  const has = (effect: Effect) => settings.effects.includes(effect);
  const unit = Math.min(w, h) / 720;

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const rect = coverRect(image.width, image.height, w, h, cameraAt(settings.motion, p));
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, rect.x, rect.y, rect.w, rect.h);

  if (has("fog")) {
    for (const bank of FOG) {
      const travel = (bank.offset + t * bank.speed) % 1;
      const cx = (travel * 1.6 - 0.3) * w;
      const cy = bank.y * h;
      const r = bank.radius * Math.max(w, h);
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      gradient.addColorStop(0, `rgba(210,215,220,${bank.alpha})`);
      gradient.addColorStop(1, "rgba(210,215,220,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }
  }

  if (has("embers")) {
    ctx.globalCompositeOperation = "lighter";
    for (const ember of EMBERS) {
      const climb = (ember.offset + t * ember.speed) % 1;
      const y = h * (1.05 - climb * 1.1);
      const x = (ember.x + Math.sin(t * 1.7 + ember.phase) * ember.sway) * w;
      const flicker = 0.55 + 0.45 * Math.sin(t * 9 + ember.phase * 3);
      const fade = Math.min(1, climb * 6) * Math.min(1, (1 - climb) * 3);
      const r = ember.size * unit * 2.2;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
      glow.addColorStop(0, `rgba(255,190,90,${0.9 * flicker * fade})`);
      glow.addColorStop(0.3, `rgba(255,110,30,${0.45 * flicker * fade})`);
      glow.addColorStop(1, "rgba(255,60,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  if (has("glitch")) {
    const bucket = Math.floor(t * 10);
    if (hash(bucket, 1) < 0.14) {
      const slices = 3 + Math.floor(hash(bucket, 2) * 6);
      for (let i = 0; i < slices; i++) {
        const sy = hash(bucket, 10 + i) * h;
        const sh = (4 + hash(bucket, 30 + i) * 40) * unit;
        const dx = (hash(bucket, 50 + i) - 0.5) * 80 * unit;
        ctx.drawImage(ctx.canvas, 0, sy, w, sh, dx, sy, w, sh);
      }
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = hash(bucket, 3) < 0.5 ? "rgba(255,0,60,0.12)" : "rgba(0,220,255,0.12)";
      ctx.fillRect(0, hash(bucket, 4) * h, w, (10 + hash(bucket, 5) * 60) * unit);
      ctx.globalCompositeOperation = "source-over";
    }
  }

  if (has("scanlines")) {
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    const step = Math.max(2, Math.round(3 * unit));
    for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, Math.max(1, step / 3));
    const band = ((t * 0.25) % 1.2) * h - 0.1 * h;
    const roll = ctx.createLinearGradient(0, band, 0, band + 0.12 * h);
    roll.addColorStop(0, "rgba(255,255,255,0)");
    roll.addColorStop(0.5, "rgba(255,255,255,0.06)");
    roll.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = roll;
    ctx.fillRect(0, band, w, 0.12 * h);
  }

  if (has("flicker")) {
    const frame = Math.floor(t * FPS);
    const dim = 0.04 + hash(frame, 6) * 0.14;
    ctx.fillStyle = `rgba(0,0,0,${dim})`;
    ctx.fillRect(0, 0, w, h);
    if (hash(Math.floor(t * 4), 7) < 0.06) {
      ctx.fillStyle = "rgba(255,240,220,0.18)";
      ctx.fillRect(0, 0, w, h);
    }
  }

  if (has("vignette")) {
    const r = Math.hypot(w, h) / 2;
    const v = ctx.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.75)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }

  const title = settings.title.trim();
  if (title) {
    const fadeIn = Math.min(1, Math.max(0, (p - 0.12) / 0.15));
    const fadeOut = Math.min(1, Math.max(0, (1 - p) / 0.08));
    const alpha = fadeIn * fadeOut;
    if (alpha > 0) {
      const size = Math.round(Math.min(w / Math.max(8, title.length * 0.75), 64 * unit));
      ctx.font = `700 ${size}px Cinzel, "Times New Roman", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const y = h * 0.82 + (1 - fadeIn) * 12 * unit;
      ctx.shadowColor = `rgba(0,0,0,${0.9 * alpha})`;
      ctx.shadowBlur = 18 * unit;
      ctx.fillStyle = `rgba(240,225,190,${alpha})`;
      ctx.fillText(title.toUpperCase(), w / 2, y, w * 0.9);
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}

/**
 * Records the clip in real time from the given canvas. Keep the tab visible
 * while it runs: browsers slow hidden tabs, which would stutter the clip.
 */
export async function recordClip(
  canvas: HTMLCanvasElement,
  image: FrameSource,
  settings: AnimateSettings,
  onProgress?: (fraction: number) => void,
) {
  const format = pickRecorderType((type) => MediaRecorder.isTypeSupported(type));
  if (!format || typeof canvas.captureStream !== "function") {
    throw new Error(
      "This browser can't record video. Try Chrome, Edge, Safari or Firefox on a computer.",
    );
  }
  if (document.fonts) await document.fonts.load("700 32px Cinzel").catch(() => undefined);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not start the renderer.");

  drawFrame(ctx, image, settings, 0);
  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, {
    mimeType: format.recorderType,
    videoBitsPerSecond: 8_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error("Recording failed. Try again."));
  });

  recorder.start(250);
  const duration = settings.durationS * 1000;
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsed = performance.now() - start;
      drawFrame(ctx, image, settings, Math.min(elapsed, duration) / 1000);
      onProgress?.(Math.min(1, elapsed / duration));
      if (elapsed >= duration) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // Hold the last frame briefly so the encoder flushes it.
  await new Promise((resolve) => setTimeout(resolve, 150));
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return { blob: new Blob(chunks, { type: format.fileType }), ...format };
}
