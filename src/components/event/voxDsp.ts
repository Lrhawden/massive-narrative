/**
 * Voice effects for vox transmissions, written as plain maths on mono
 * Float32Array samples so they run anywhere (browser, worker, tests) and give
 * the same result every time. No Web Audio graph is needed.
 */

export type VoiceLayer = {
  /** Pitch of this extra voice relative to the main one (0.5 = an octave down). */
  pitch: number;
  gain: number;
  delayMs?: number;
};

export type VoiceFx = {
  /** Playback-rate pitch: below 1 is deeper and bigger, above 1 is higher and smaller. */
  pitch: number;
  /** Final speaking rate (1 = the model's normal pace). */
  tempo: number;
  /** Low-end boost in dB, for chest and armour. */
  bass?: number;
  /** Band-limit like a vox-caster or helm grille. */
  band?: { low: number; high: number };
  /** Saturation, 0..1. */
  drive?: number;
  /** Ring modulation: the metallic, inhuman edge. */
  ring?: { hz: number; mix: number };
  /** Bit and sample-rate reduction: cogitators and servitors. */
  crush?: { bits: number; hold: number };
  /** Extra voices layered on the main one: daemons, choirs, hive minds. */
  layers?: VoiceLayer[];
  /** Amplitude wobble: gurgles, psychic warble. */
  tremolo?: { hz: number; depth: number };
  /** Short echo or comb: metal halls, flanged machine voices. */
  echo?: { ms: number; feedback: number; mix: number };
  /** Room size in seconds and wet mix. */
  reverb?: { seconds: number; mix: number };
  /** Background hiss level, 0..0.2. */
  static?: number;
  /** Vox clicks and squelch at start and end. */
  squelch?: boolean;
};

/** Small deterministic PRNG (mulberry32). */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Changes pitch and length together, like a tape played faster or slower. */
export function resample(input: Float32Array, rate: number) {
  if (rate === 1) return input.slice();
  const length = Math.max(1, Math.floor(input.length / rate));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const pos = i * rate;
    const index = Math.floor(pos);
    const frac = pos - index;
    const a = input[index] ?? 0;
    const b = input[index + 1] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

/**
 * Pitch shift that keeps the length (granular overlap-add). Slightly grainy,
 * which suits the daemonic and machine layers it is used for.
 */
export function pitchShift(input: Float32Array, sampleRate: number, ratio: number, grainMs = 60) {
  if (ratio === 1) return input.slice();
  const grain = Math.max(32, Math.round((grainMs / 1000) * sampleRate));
  const hop = Math.floor(grain / 2);
  const out = new Float32Array(input.length);
  const window = new Float32Array(grain);
  for (let i = 0; i < grain; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (grain - 1));
  for (let start = 0; start < input.length; start += hop) {
    for (let i = 0; i < grain; i++) {
      const target = start + i;
      if (target >= out.length) break;
      const pos = start + i * ratio;
      const index = Math.floor(pos);
      if (index + 1 >= input.length) continue;
      const frac = pos - index;
      const sample = input[index]! + (input[index + 1]! - input[index]!) * frac;
      out[target] = out[target]! + sample * window[i]!;
    }
  }
  return out;
}

type BiquadType = "lowpass" | "highpass" | "lowshelf";

/** Standard RBJ biquad filter. */
export function biquad(
  input: Float32Array,
  sampleRate: number,
  type: BiquadType,
  freq: number,
  q = Math.SQRT1_2,
  gainDb = 0,
) {
  const f = Math.min(freq, sampleRate * 0.45);
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * q);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (type === "lowpass") {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === "highpass") {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else {
    const A = Math.pow(10, gainDb / 40);
    const s = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cos + s);
    b1 = 2 * A * (A - 1 - (A + 1) * cos);
    b2 = A * (A + 1 - (A - 1) * cos - s);
    a0 = A + 1 + (A - 1) * cos + s;
    a1 = -2 * (A - 1 + (A + 1) * cos);
    a2 = A + 1 + (A - 1) * cos - s;
  }
  const out = new Float32Array(input.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i]!;
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    out[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
  return out;
}

export function drive(input: Float32Array, amount: number) {
  const pre = 1 + amount * 18;
  const norm = Math.tanh(pre);
  return input.map((x) => Math.tanh(x * pre) / norm);
}

export function ringMod(input: Float32Array, sampleRate: number, hz: number, mix: number) {
  return input.map(
    (x, i) => x * (1 - mix) + x * Math.sin((2 * Math.PI * hz * i) / sampleRate) * mix * 1.6,
  );
}

export function crush(input: Float32Array, bits: number, hold: number) {
  const steps = Math.pow(2, Math.max(1, bits) - 1);
  const out = new Float32Array(input.length);
  const every = Math.max(1, Math.round(hold));
  let held = 0;
  for (let i = 0; i < input.length; i++) {
    if (i % every === 0) held = Math.round(input[i]! * steps) / steps;
    out[i] = held;
  }
  return out;
}

export function tremolo(input: Float32Array, sampleRate: number, hz: number, depth: number) {
  return input.map(
    (x, i) => x * (1 - depth / 2 + (depth / 2) * Math.sin((2 * Math.PI * hz * i) / sampleRate)),
  );
}

/** Feedback echo; the output is extended so the tail is not cut off. */
export function echo(
  input: Float32Array,
  sampleRate: number,
  ms: number,
  feedback: number,
  mix: number,
) {
  const delay = Math.max(1, Math.round((ms / 1000) * sampleRate));
  const tail = Math.min(
    sampleRate * 2,
    Math.round((delay * Math.log(0.001)) / Math.log(Math.max(0.01, feedback))),
  );
  const out = new Float32Array(input.length + Math.max(0, tail));
  const line = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    const dry = input[i] ?? 0;
    const delayed = i >= delay ? line[i - delay]! : 0;
    line[i] = dry + delayed * feedback;
    out[i] = dry + delayed * mix;
  }
  return out;
}

/** Schroeder reverb (four combs, two all-passes); extends the output by the room's decay. */
export function reverb(input: Float32Array, sampleRate: number, seconds: number, mix: number) {
  const scale = sampleRate / 44100;
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round(d * scale * (0.6 + seconds * 0.25)));
  const allpasses = [225, 556].map((d) => Math.round(d * scale));
  const tail = Math.round(seconds * sampleRate);
  const length = input.length + tail;
  const wet = new Float32Array(length);
  for (const delay of combs) {
    const g = Math.pow(10, (-3 * delay) / (seconds * sampleRate));
    const buffer = new Float32Array(delay);
    let lowpass = 0;
    for (let i = 0; i < length; i++) {
      const index = i % delay;
      const delayed = buffer[index]!;
      lowpass = delayed * 0.7 + lowpass * 0.3;
      buffer[index] = (input[i] ?? 0) + lowpass * g;
      wet[i] = wet[i]! + delayed / combs.length;
    }
  }
  for (const delay of allpasses) {
    const buffer = new Float32Array(delay);
    for (let i = 0; i < length; i++) {
      const index = i % delay;
      const delayed = buffer[index]!;
      const x = wet[i]!;
      buffer[index] = x + delayed * 0.5;
      wet[i] = delayed - x * 0.5;
    }
  }
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = (input[i] ?? 0) * (1 - mix * 0.5) + wet[i]! * mix * 1.4;
  return out;
}

export function addStatic(input: Float32Array, sampleRate: number, level: number, seed = 11) {
  const rand = prng(seed);
  const noise = new Float32Array(input.length);
  for (let i = 0; i < noise.length; i++) noise[i] = (rand() * 2 - 1) * level;
  const filtered = biquad(biquad(noise, sampleRate, "highpass", 900), sampleRate, "lowpass", 5000);
  return input.map((x, i) => x + filtered[i]! * (0.7 + 0.3 * Math.sin(i / (sampleRate * 0.37))));
}

/** Seconds of squelch added before the voice starts. */
export const SQUELCH_LEAD_S = 0.22;

/** Vox-caster open and close: a click, a short burst of static and a tone. */
export function squelch(input: Float32Array, sampleRate: number) {
  const lead = Math.round(SQUELCH_LEAD_S * sampleRate);
  const trail = Math.round(0.25 * sampleRate);
  const out = new Float32Array(lead + input.length + trail);
  const rand = prng(99);
  const burst = (start: number, length: number, tone: number) => {
    for (let i = 0; i < length; i++) {
      const env = Math.min(1, i / 40) * Math.max(0, 1 - i / length);
      const noise = (rand() * 2 - 1) * 0.35;
      const beep = i < length * 0.45 ? Math.sin((2 * Math.PI * tone * i) / sampleRate) * 0.25 : 0;
      out[start + i] = out[start + i]! + (noise + beep) * env;
    }
  };
  burst(0, Math.round(lead * 0.8), 1200);
  out.set(input, lead);
  burst(lead + input.length + Math.round(trail * 0.1), Math.round(trail * 0.7), 900);
  return out;
}

export function normalize(input: Float32Array, peak = 0.89) {
  let max = 0;
  for (const x of input) max = Math.max(max, Math.abs(x));
  if (max === 0) return input.slice();
  const gain = peak / max;
  return input.map((x) => x * gain);
}

/** Runs the full chain for a voice preset. Returns the processed audio and how far timings moved. */
export function processVoice(input: Float32Array, sampleRate: number, fx: VoiceFx) {
  let x = resample(input, fx.pitch);
  if (fx.layers?.length) {
    const base = x;
    const mixed = base.slice();
    for (const layer of fx.layers) {
      const shifted = pitchShift(base, sampleRate, layer.pitch);
      const offset = Math.round(((layer.delayMs ?? 0) / 1000) * sampleRate);
      for (let i = 0; i + offset < mixed.length; i++)
        mixed[i + offset] = mixed[i + offset]! + shifted[i]! * layer.gain;
    }
    x = mixed;
  }
  if (fx.bass) x = biquad(x, sampleRate, "lowshelf", 180, Math.SQRT1_2, fx.bass);
  if (fx.band) {
    x = biquad(x, sampleRate, "highpass", fx.band.low);
    x = biquad(x, sampleRate, "lowpass", fx.band.high);
  }
  x = normalize(x, 0.9);
  if (fx.drive) x = drive(x, fx.drive);
  if (fx.ring) x = ringMod(x, sampleRate, fx.ring.hz, fx.ring.mix);
  if (fx.crush) x = crush(x, fx.crush.bits, fx.crush.hold);
  if (fx.tremolo) x = tremolo(x, sampleRate, fx.tremolo.hz, fx.tremolo.depth);
  if (fx.echo) x = echo(x, sampleRate, fx.echo.ms, fx.echo.feedback, fx.echo.mix);
  if (fx.reverb) x = reverb(x, sampleRate, fx.reverb.seconds, fx.reverb.mix);
  x = normalize(x, 0.85);
  if (fx.static) x = addStatic(x, sampleRate, fx.static);
  let leadS = 0;
  if (fx.squelch) {
    x = squelch(x, sampleRate);
    leadS = SQUELCH_LEAD_S;
  }
  return { samples: normalize(x, 0.89), timeScale: 1 / fx.pitch, leadS };
}

/** 16-bit mono PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

/** Loudness (0..1) per video frame, for drawing a voice waveform. */
export function envelope(samples: Float32Array, sampleRate: number, fps: number) {
  const per = Math.max(1, Math.round(sampleRate / fps));
  const frames = Math.ceil(samples.length / per);
  const out = new Float32Array(frames);
  let max = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const end = Math.min(samples.length, (f + 1) * per);
    for (let i = f * per; i < end; i++) sum += samples[i]! * samples[i]!;
    out[f] = Math.sqrt(sum / Math.max(1, end - f * per));
    max = Math.max(max, out[f]!);
  }
  return max ? out.map((v) => v / max) : out;
}
