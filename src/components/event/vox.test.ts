import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  biquad,
  crush,
  encodeWav,
  envelope,
  pitchShift,
  processVoice,
  resample,
  squelch,
  SQUELCH_LEAD_S,
} from "./voxDsp";
import {
  VOICE_GROUPS,
  VOICE_PRESETS,
  modelSpeed,
  speechText,
  splitScript,
  voicePreset,
} from "./voicePresets";

const SR = 24000;

function tone(hz: number, seconds: number) {
  const out = new Float32Array(Math.round(SR * seconds));
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR);
  return out;
}

/** Rough pitch from zero crossings. */
function pitchOf(samples: Float32Array) {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) if (samples[i - 1]! < 0 && samples[i]! >= 0) crossings++;
  return crossings / (samples.length / SR);
}

function rms(samples: Float32Array) {
  let sum = 0;
  for (const x of samples) sum += x * x;
  return Math.sqrt(sum / samples.length);
}

describe("vox effects", () => {
  test("resampling lowers pitch and lengthens audio together", () => {
    const out = resample(tone(200, 1), 0.5);
    assert.equal(out.length, SR * 2);
    assert.ok(Math.abs(pitchOf(out) - 100) < 3);
  });

  test("pitch shift keeps the length but moves the pitch", () => {
    const out = pitchShift(tone(200, 1), SR, 0.5);
    assert.equal(out.length, SR);
    const middle = out.slice(SR * 0.2, SR * 0.8);
    assert.ok(Math.abs(pitchOf(middle) - 100) < 15, `got ${pitchOf(middle)}`);
  });

  test("filters pass their band and cut the rest", () => {
    const low = tone(100, 0.5);
    const high = tone(6000, 0.5);
    assert.ok(rms(biquad(low, SR, "highpass", 1000)) < rms(low) * 0.1);
    assert.ok(rms(biquad(high, SR, "lowpass", 1000)) < rms(high) * 0.1);
    assert.ok(rms(biquad(low, SR, "lowpass", 1000)) > rms(low) * 0.9);
  });

  test("bit crushing quantises to the given depth", () => {
    const out = crush(new Float32Array([0.1, 0.33, -0.7, 0.9]), 3, 1);
    for (const x of out) assert.equal(Math.round(x * 4), x * 4);
  });

  test("squelch adds clicks around the voice without moving it out of place", () => {
    const voice = tone(300, 0.5);
    const out = squelch(voice, SR);
    const lead = Math.round(SQUELCH_LEAD_S * SR);
    assert.ok(out.length > voice.length);
    assert.equal(out[lead + 100], voice[100]);
  });

  test("every preset produces clean, audible, unclipped audio", () => {
    const voice = tone(180, 1.2);
    for (const preset of VOICE_PRESETS) {
      const { samples, timeScale, leadS } = processVoice(voice, SR, preset.fx);
      let peak = 0;
      for (const x of samples) {
        assert.ok(Number.isFinite(x), `${preset.id} produced NaN`);
        peak = Math.max(peak, Math.abs(x));
      }
      assert.ok(peak > 0.5 && peak <= 0.9, `${preset.id} peak ${peak}`);
      assert.ok(samples.length >= Math.floor(voice.length * timeScale), `${preset.id} lost audio`);
      assert.equal(leadS, preset.fx.squelch ? SQUELCH_LEAD_S : 0);
    }
  });

  test("WAV files have a valid header and size", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), SR);
    const text = (from: number, to: number) => String.fromCharCode(...wav.slice(from, to));
    assert.equal(text(0, 4), "RIFF");
    assert.equal(text(8, 12), "WAVE");
    assert.equal(wav.length, 44 + 8);
    const view = new DataView(wav.buffer);
    assert.equal(view.getUint32(24, true), SR);
    assert.equal(view.getInt16(46, true), 32767);
    assert.equal(view.getInt16(48, true), -32768);
  });

  test("the waveform envelope is one value per frame, scaled 0..1", () => {
    const quiet = new Float32Array(SR / 2);
    const loud = tone(200, 0.5);
    const both = new Float32Array(SR);
    both.set(quiet);
    both.set(loud, SR / 2);
    const levels = envelope(both, SR, 30);
    assert.equal(levels.length, 30);
    assert.equal(levels[2], 0);
    assert.ok(Math.abs(levels[25]! - 1) < 0.05);
  });
});

describe("voice presets and scripts", () => {
  test("presets have unique ids, known groups and sample lines", () => {
    const ids = new Set(VOICE_PRESETS.map((preset) => preset.id));
    assert.equal(ids.size, VOICE_PRESETS.length);
    assert.ok(VOICE_PRESETS.length >= 30);
    for (const preset of VOICE_PRESETS) {
      assert.ok(VOICE_GROUPS.includes(preset.group));
      assert.match(preset.voice, /^[ab][fm]_[a-z]+$/);
      assert.ok(preset.sample.length > 10);
    }
    for (const group of VOICE_GROUPS)
      assert.ok(VOICE_PRESETS.some((preset) => preset.group === group));
    assert.equal(voicePreset("ork-warboss")?.name, "Ork Warboss");
    assert.equal(voicePreset("missing"), null);
    assert.equal(voicePreset(null), null);
  });

  test("model speed lands on the intended pace after pitching, within the model's range", () => {
    assert.equal(modelSpeed({ pitch: 1, tempo: 1 }), 1);
    assert.ok(Math.abs(modelSpeed({ pitch: 0.8, tempo: 1 }) * 0.8 - 1) < 1e-9);
    for (const preset of VOICE_PRESETS) {
      const speed = modelSpeed(preset.fx);
      assert.ok(speed >= 0.5 && speed <= 2, `${preset.id} speed ${speed}`);
    }
  });

  test("dispatch markup is turned into plain spoken text", () => {
    assert.equal(
      speechText("++ PRIORITY ALPHA ++\n\nThe **refinery** has _fallen_.\nHold the line"),
      "PRIORITY ALPHA. The refinery has fallen. Hold the line",
    );
  });

  test("scripts split into sentence lines that fit the model", () => {
    assert.deepEqual(splitScript("Hold. Hold the line! Who goes there?"), [
      "Hold.",
      "Hold the line!",
      "Who goes there?",
    ]);
    const long = `${"word ".repeat(30)}, ${"more ".repeat(30)}, ${"end ".repeat(10)}.`;
    const lines = splitScript(long, 160);
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(line.length <= 160, line);
    assert.deepEqual(splitScript("   "), []);
    assert.deepEqual(splitScript("No full stop"), ["No full stop"]);
  });
});
