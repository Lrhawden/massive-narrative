import type { VoiceFx } from "./voxDsp";

/**
 * 40k character voices. Each one is a free Kokoro base voice plus an effects
 * chain (see voxDsp). Ids are stored on senders, so never rename an id: add a
 * new preset instead.
 */

export type VoiceGroup = "Imperium" | "Xenos" | "Chaos" | "Narrators";

export type VoicePreset = {
  id: string;
  name: string;
  group: VoiceGroup;
  /** Kokoro base voice id. */
  voice: string;
  fx: VoiceFx;
  sample: string;
};

export const VOICE_GROUPS: VoiceGroup[] = ["Imperium", "Xenos", "Chaos", "Narrators"];

export const VOICE_PRESETS: VoicePreset[] = [
  // Imperium
  {
    id: "sm-captain",
    name: "Space Marine Captain",
    group: "Imperium",
    voice: "am_onyx",
    fx: { pitch: 0.86, tempo: 0.95, bass: 5, drive: 0.15, reverb: { seconds: 0.6, mix: 0.12 } },
    sample:
      "Brothers. The enemy stands before the gate. We will not yield one stride of this ground.",
  },
  {
    id: "sm-helm",
    name: "Space Marine (helm vox)",
    group: "Imperium",
    voice: "am_michael",
    fx: {
      pitch: 0.88,
      tempo: 0.95,
      bass: 2,
      band: { low: 260, high: 3600 },
      drive: 0.35,
      reverb: { seconds: 0.3, mix: 0.08 },
      squelch: true,
    },
    sample: "Squad Tarvus, advancing on the objective. Contact, left flank. Engaging.",
  },
  {
    id: "space-wolf",
    name: "Space Wolf",
    group: "Imperium",
    voice: "am_fenrir",
    fx: { pitch: 0.84, tempo: 1, bass: 5, drive: 0.3, reverb: { seconds: 0.5, mix: 0.1 } },
    sample: "Ha! Let them come. The pack is hungry, and the saga of this day is not yet sung.",
  },
  {
    id: "chaplain",
    name: "Chaplain",
    group: "Imperium",
    voice: "bm_george",
    fx: {
      pitch: 0.82,
      tempo: 0.88,
      band: { low: 180, high: 5000 },
      drive: 0.25,
      echo: { ms: 140, feedback: 0.25, mix: 0.18 },
      reverb: { seconds: 2.2, mix: 0.3 },
    },
    sample:
      "Suffer not the heretic to live. Their screams shall be our hymn, and their ruin our prayer.",
  },
  {
    id: "librarian",
    name: "Librarian (psyker)",
    group: "Imperium",
    voice: "bm_lewis",
    fx: {
      pitch: 0.9,
      tempo: 0.9,
      layers: [{ pitch: 0.5, gain: 0.25 }],
      tremolo: { hz: 5, depth: 0.15 },
      reverb: { seconds: 1.5, mix: 0.3 },
    },
    sample: "I have seen the threads of what is to come. The warp churns. Something approaches.",
  },
  {
    id: "guard-vox",
    name: "Guard Officer (vox-caster)",
    group: "Imperium",
    voice: "bm_daniel",
    fx: {
      pitch: 1,
      tempo: 1.05,
      band: { low: 420, high: 3000 },
      drive: 0.4,
      static: 0.05,
      squelch: true,
    },
    sample:
      "Command, this is Fourth Company. We are pinned at the ridge. Requesting artillery, over.",
  },
  {
    id: "commissar",
    name: "Commissar",
    group: "Imperium",
    voice: "bm_george",
    fx: {
      pitch: 0.95,
      tempo: 1,
      drive: 0.25,
      band: { low: 300, high: 3800 },
      static: 0.02,
      squelch: true,
    },
    sample: "Any soldier who takes one step backward will be shot. The Emperor protects. I do not.",
  },
  {
    id: "inquisitor",
    name: "Inquisitor",
    group: "Imperium",
    voice: "bm_lewis",
    fx: { pitch: 0.92, tempo: 0.9, bass: 2, reverb: { seconds: 1.2, mix: 0.18 } },
    sample:
      "Innocence proves nothing. You will tell me everything, and then I will decide what you are.",
  },
  {
    id: "preacher",
    name: "Ecclesiarchy Preacher",
    group: "Imperium",
    voice: "bm_fable",
    fx: {
      pitch: 0.95,
      tempo: 0.92,
      echo: { ms: 220, feedback: 0.3, mix: 0.2 },
      reverb: { seconds: 3, mix: 0.35 },
    },
    sample:
      "Rejoice, for the Emperor watches over the faithful, and His wrath falls upon the unclean.",
  },
  {
    id: "sister",
    name: "Sister of Battle",
    group: "Imperium",
    voice: "bf_emma",
    fx: {
      pitch: 0.97,
      tempo: 0.95,
      band: { low: 250, high: 4500 },
      drive: 0.15,
      reverb: { seconds: 1, mix: 0.15 },
    },
    sample: "By the Emperor's grace, we bring the cleansing flame. Sisters, purge them.",
  },
  {
    id: "tech-priest",
    name: "Tech-Priest (Mechanicus)",
    group: "Imperium",
    voice: "am_echo",
    fx: {
      pitch: 0.9,
      tempo: 0.9,
      layers: [{ pitch: 0.5, gain: 0.3 }],
      band: { low: 200, high: 5000 },
      ring: { hz: 40, mix: 0.5 },
      crush: { bits: 8, hold: 2 },
    },
    sample:
      "The machine spirit is displeased. Applying sacred unguents. Recalculating firing solution.",
  },
  {
    id: "servitor",
    name: "Servitor",
    group: "Imperium",
    voice: "am_eric",
    fx: {
      pitch: 0.78,
      tempo: 0.8,
      band: { low: 300, high: 3000 },
      ring: { hz: 30, mix: 0.7 },
      crush: { bits: 6, hold: 3 },
    },
    sample: "Task acknowledged. Task acknowledged. Compliance is mandatory.",
  },
  {
    id: "cogitator",
    name: "Cogitator / servo-skull",
    group: "Imperium",
    voice: "af_nicole",
    fx: {
      pitch: 1.1,
      tempo: 1.1,
      band: { low: 500, high: 4000 },
      ring: { hz: 90, mix: 0.3 },
      crush: { bits: 5, hold: 4 },
    },
    sample: "Data-stream received. Casualty projection: forty-one percent. Advise withdrawal.",
  },
  // Xenos
  {
    id: "ork-warboss",
    name: "Ork Warboss",
    group: "Xenos",
    voice: "am_fenrir",
    fx: { pitch: 0.72, tempo: 1.08, bass: 7, band: { low: 110, high: 6000 }, drive: 0.6 },
    sample:
      "Oi! Ya call dat a fight? Get stuck in, ya gits! Dis is da best WAAAGH since da last one!",
  },
  {
    id: "ork-boy",
    name: "Ork Boy",
    group: "Xenos",
    voice: "am_puck",
    fx: { pitch: 0.8, tempo: 1.12, bass: 4, drive: 0.5 },
    sample: "Red ones go fasta! Everyone knows dat. Now where's da fightin'?",
  },
  {
    id: "gretchin",
    name: "Gretchin",
    group: "Xenos",
    voice: "am_puck",
    fx: { pitch: 1.45, tempo: 1.2, band: { low: 400, high: 7000 }, drive: 0.2 },
    sample: "Not me boss! It woz 'im! I woz just 'oldin' it for a mate!",
  },
  {
    id: "necron-lord",
    name: "Necron Overlord",
    group: "Xenos",
    voice: "bm_lewis",
    fx: {
      pitch: 0.85,
      tempo: 0.85,
      ring: { hz: 55, mix: 0.45 },
      echo: { ms: 35, feedback: 0.5, mix: 0.3 },
      reverb: { seconds: 1.8, mix: 0.25 },
    },
    sample:
      "Sixty million years I have slept. Your little empire is a rounding error in my dynasty.",
  },
  {
    id: "necron-warrior",
    name: "Necron Warrior",
    group: "Xenos",
    voice: "am_onyx",
    fx: {
      pitch: 0.7,
      tempo: 0.75,
      ring: { hz: 30, mix: 0.8 },
      crush: { bits: 6, hold: 2 },
      echo: { ms: 20, feedback: 0.6, mix: 0.4 },
    },
    sample: "Organic. Lifeform. Detected. Commencing. Purge.",
  },
  {
    id: "farseer",
    name: "Aeldari Farseer",
    group: "Xenos",
    voice: "bf_alice",
    fx: {
      pitch: 1.03,
      tempo: 0.9,
      layers: [{ pitch: 1.5, gain: 0.12, delayMs: 30 }],
      tremolo: { hz: 3, depth: 0.08 },
      reverb: { seconds: 2.5, mix: 0.35 },
    },
    sample:
      "You see only the battle before you, mon-keigh. I see the ten thousand paths that follow it.",
  },
  {
    id: "drukhari",
    name: "Drukhari Archon",
    group: "Xenos",
    voice: "bm_fable",
    fx: {
      pitch: 0.98,
      tempo: 0.95,
      band: { low: 300, high: 8000 },
      drive: 0.1,
      echo: { ms: 6, feedback: 0.6, mix: 0.35 },
      reverb: { seconds: 0.6, mix: 0.15 },
    },
    sample:
      "Do not die too quickly. Your suffering is the only thing about you worth anything to me.",
  },
  {
    id: "tau",
    name: "T'au Commander (translator)",
    group: "Xenos",
    voice: "am_liam",
    fx: {
      pitch: 1.02,
      tempo: 1,
      band: { low: 350, high: 5000 },
      ring: { hz: 120, mix: 0.12 },
      crush: { bits: 10, hold: 1 },
      echo: { ms: 12, feedback: 0.3, mix: 0.2 },
    },
    sample: "For the Greater Good, we offer you this one chance to join us. Choose wisely.",
  },
  {
    id: "hive-mind",
    name: "Tyranid Hive Mind",
    group: "Xenos",
    voice: "am_onyx",
    fx: {
      pitch: 0.62,
      tempo: 0.78,
      layers: [
        { pitch: 0.5, gain: 0.6 },
        { pitch: 1.5, gain: 0.15, delayMs: 40 },
      ],
      tremolo: { hz: 7, depth: 0.3 },
      reverb: { seconds: 3.5, mix: 0.5 },
    },
    sample: "We are the swarm. We are hunger. Your world is already ours.",
  },
  {
    id: "patriarch",
    name: "Genestealer Patriarch",
    group: "Xenos",
    voice: "am_echo",
    fx: {
      pitch: 0.75,
      tempo: 0.85,
      layers: [{ pitch: 0.5, gain: 0.35 }],
      drive: 0.2,
      reverb: { seconds: 1.6, mix: 0.3 },
    },
    sample: "Come closer, child. The family has waited so long for you.",
  },
  // Chaos
  {
    id: "chaos-lord",
    name: "Chaos Lord",
    group: "Chaos",
    voice: "am_onyx",
    fx: {
      pitch: 0.8,
      tempo: 0.9,
      layers: [{ pitch: 0.5, gain: 0.45 }],
      drive: 0.35,
      reverb: { seconds: 1.2, mix: 0.2 },
    },
    sample: "Your false Emperor is a corpse on a golden chair. Kneel to the true gods, or burn.",
  },
  {
    id: "khorne",
    name: "Khorne Berzerker",
    group: "Chaos",
    voice: "am_fenrir",
    fx: {
      pitch: 0.78,
      tempo: 1.1,
      bass: 6,
      band: { low: 100, high: 5000 },
      layers: [{ pitch: 0.5, gain: 0.3 }],
      drive: 0.8,
    },
    sample: "Blood for the Blood God! Skulls for the Skull Throne! Kill! Maim! Burn!",
  },
  {
    id: "nurgle",
    name: "Plague Marine (Nurgle)",
    group: "Chaos",
    voice: "am_santa",
    fx: {
      pitch: 0.8,
      tempo: 0.85,
      band: { low: 150, high: 3000 },
      drive: 0.3,
      tremolo: { hz: 9, depth: 0.35 },
    },
    sample: "Do not fear the rot, brother. Grandfather's gifts are given freely, to all.",
  },
  {
    id: "tzeentch",
    name: "Tzeentch Sorcerer",
    group: "Chaos",
    voice: "bm_daniel",
    fx: {
      pitch: 0.95,
      tempo: 0.92,
      layers: [
        { pitch: 1.33, gain: 0.25, delayMs: 15 },
        { pitch: 0.75, gain: 0.25, delayMs: 30 },
      ],
      reverb: { seconds: 2, mix: 0.3 },
    },
    sample: "Every plan you make was mine first. Just as I foresaw. Just as I always foresee.",
  },
  {
    id: "slaanesh",
    name: "Slaaneshi Herald",
    group: "Chaos",
    voice: "af_bella",
    fx: {
      pitch: 1,
      tempo: 0.9,
      layers: [
        { pitch: 0.5, gain: 0.2 },
        { pitch: 1, gain: 0.4, delayMs: 25 },
      ],
      reverb: { seconds: 2, mix: 0.35 },
    },
    sample: "Such exquisite despair. Show me more. Show me everything you have.",
  },
  {
    id: "daemon",
    name: "Greater Daemon",
    group: "Chaos",
    voice: "am_onyx",
    fx: {
      pitch: 0.6,
      tempo: 0.75,
      layers: [{ pitch: 0.5, gain: 0.7 }],
      drive: 0.45,
      reverb: { seconds: 3, mix: 0.4 },
    },
    sample: "I have devoured worlds older than your species. You are nothing. Less than nothing.",
  },
  // Narrators
  {
    id: "narrator",
    name: "Imperial Narrator",
    group: "Narrators",
    voice: "bm_george",
    fx: { pitch: 1, tempo: 0.92, bass: 2, reverb: { seconds: 0.8, mix: 0.1 } },
    sample: "In the grim darkness of the far future, there is only war.",
  },
  {
    id: "narrator-female",
    name: "Herald (female narrator)",
    group: "Narrators",
    voice: "bf_isabella",
    fx: { pitch: 1, tempo: 0.95, reverb: { seconds: 0.8, mix: 0.1 } },
    sample: "Turn three begins. The lines have broken, and the gate lies open.",
  },
  {
    id: "narrator-plain",
    name: "Plain voice (no effects)",
    group: "Narrators",
    voice: "am_michael",
    fx: { pitch: 1, tempo: 1 },
    sample: "This is a test of the vox system. All stations, please acknowledge.",
  },
];

export const DEFAULT_VOICE_ID = "narrator";

export function voicePreset(id: string | null | undefined) {
  return VOICE_PRESETS.find((preset) => preset.id === id) ?? null;
}

/**
 * The model's speed setting. Pitch is changed by replaying faster or slower
 * afterwards, which also changes the pace, so speak at tempo ÷ pitch to land
 * on the wanted pace.
 */
export function modelSpeed(fx: VoiceFx) {
  return Math.min(2, Math.max(0.5, fx.tempo / fx.pitch));
}

/** Dispatch markup removed so the voice reads words, not symbols. */
export function speechText(markup: string) {
  return markup
    .replace(/\+\+/g, " ")
    .replace(/[*_#>`~|[\]]/g, "")
    .replace(/\s*\n\s*\n\s*/g, ". ")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/(\.\s*){2,}/g, ". ")
    .replace(/^[\s.]+/, "")
    .trim();
}

/**
 * Splits a script into spoken lines: one sentence each, long sentences broken
 * at commas, so each fits the model and doubles as a subtitle.
 */
export function splitScript(text: string, maxChars = 160) {
  const sentences = speechText(text).match(/[^.!?]+[.!?]*["')\]]*\s*/g) ?? [];
  const lines: string[] = [];
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length <= maxChars) {
      lines.push(sentence);
      continue;
    }
    let current = "";
    for (const part of sentence.split(/(?<=[,;:])\s+/)) {
      if (current && (current + " " + part).length > maxChars) {
        lines.push(current);
        current = part;
      } else {
        current = current ? `${current} ${part}` : part;
      }
      while (current.length > maxChars) {
        const cut = current.lastIndexOf(" ", maxChars);
        const at = cut > maxChars / 2 ? cut : maxChars;
        lines.push(current.slice(0, at).trim());
        current = current.slice(at).trim();
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}
