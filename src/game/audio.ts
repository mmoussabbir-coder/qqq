import { CutsceneMood, CutsceneSpeakerId, FootstepMaterial, ZONES, ZoneId } from './types';

export interface CutsceneVoiceProfile {
  baseHz: number;
  wave: OscillatorType;
  overtoneWave: OscillatorType;
  overtoneMult: number;
  overtoneVol: number;
  keyClickHz: number;
  keyClickVol: number;
  glide: number;
  durSec: number;
}

const SPEAKER_VOICE_PROFILES: Record<CutsceneSpeakerId, CutsceneVoiceProfile> = {
  nova: {
    baseHz: 465,
    wave: 'triangle',
    overtoneWave: 'sine',
    overtoneMult: 2.0,
    overtoneVol: 0.04,
    keyClickHz: 2600,
    keyClickVol: 0.045,
    glide: 1.07,
    durSec: 0.052,
  },
  ai: {
    baseHz: 630,
    wave: 'sine',
    overtoneWave: 'sine',
    overtoneMult: 1.5,
    overtoneVol: 0.05,
    keyClickHz: 3400,
    keyClickVol: 0.055,
    glide: 1.02,
    durSec: 0.048,
  },
  sentinel: {
    baseHz: 146,
    wave: 'sawtooth',
    overtoneWave: 'square',
    overtoneMult: 0.5,
    overtoneVol: 0.055,
    keyClickHz: 1350,
    keyClickVol: 0.05,
    glide: 0.91,
    durSec: 0.068,
  },
  system: {
    baseHz: 510,
    wave: 'triangle',
    overtoneWave: 'sine',
    overtoneMult: 1.5,
    overtoneVol: 0.025,
    keyClickHz: 3200,
    keyClickVol: 0.036,
    glide: 1.0,
    durSec: 0.036,
  },
};

const MOOD_VOICE_MOD: Record<CutsceneMood, { pitchMult: number; volMult: number; glitchNoise: number }> = {
  calm: { pitchMult: 1.0, volMult: 1.0, glitchNoise: 0 },
  alert: { pitchMult: 1.15, volMult: 1.12, glitchNoise: 0.015 },
  corrupted: { pitchMult: 0.94, volMult: 1.08, glitchNoise: 0.045 },
};

const DIALOGUE_SCALE_SEMITONES = [0, 2, 3, 5, 7, 10, 12];

/** Returns effective voice & keystroke profile for a cutscene speaker and mood */
export function getCutsceneVoiceProfile(
  speaker: CutsceneSpeakerId,
  mood: CutsceneMood = 'calm'
): CutsceneVoiceProfile & { moodPitchMult: number; volMult: number; glitchNoise: number } {
  const base = SPEAKER_VOICE_PROFILES[speaker] ?? SPEAKER_VOICE_PROFILES.nova;
  const mod = MOOD_VOICE_MOD[mood] ?? MOOD_VOICE_MOD.calm;
  return {
    ...base,
    moodPitchMult: mod.pitchMult,
    volMult: mod.volMult,
    glitchNoise: mod.glitchNoise,
  };
}

/** Computes pitch ratio and cadence pause in ms for a single typed dialogue character */
export function computeDialogueCharAudio(
  char: string,
  charIndex: number,
  speaker: CutsceneSpeakerId,
  mood: CutsceneMood = 'calm'
): { silent: boolean; isSoftPunct: boolean; freqHz: number; pauseMs: number } {
  if (!char || /\s/.test(char)) {
    return { silent: true, isSoftPunct: false, freqHz: 0, pauseMs: 18 };
  }
  const prof = getCutsceneVoiceProfile(speaker, mood);
  const base = prof.baseHz * prof.moodPitchMult;

  if (char === ',' || char === ';' || char === ':' || char === '-' || char === '—') {
    return { silent: false, isSoftPunct: true, freqHz: base * 0.72, pauseMs: 56 };
  }
  if (char === '.' || char === '!' || char === '?') {
    const mult = char === '?' ? 1.34 : char === '!' ? 1.26 : 0.9;
    return { silent: false, isSoftPunct: false, freqHz: base * mult, pauseMs: 112 };
  }

  const code = char.charCodeAt(0);
  const semi = DIALOGUE_SCALE_SEMITONES[(code + charIndex * 3) % DIALOGUE_SCALE_SEMITONES.length];
  const isVowel = /[aeiouyàâäéèêëîïôöùûü]/i.test(char);
  const vowelLift = isVowel ? 1.06 : 1.0;
  const semiMult = Math.pow(2, semi / 12);
  const jitter =
    mood === 'corrupted'
      ? 0.88 + ((code * 19 + charIndex * 31) % 25) * 0.01
      : 0.97 + ((charIndex * 13) % 7) * 0.01;
  return {
    silent: false,
    isSoftPunct: false,
    freqHz: base * semiMult * vowelLift * jitter,
    pauseMs: 24,
  };
}

const AUDIO_SETTINGS_KEY = 'gravity_protocol_audio_v1';

export interface AudioSettings {
  musicVolume: number;
  sfxVolume: number;
}

export function loadAudioSettings(): AudioSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<AudioSettings>;
        const mv = typeof p.musicVolume === 'number' ? Math.max(0, Math.min(1, p.musicVolume)) : 0.78;
        const sv = typeof p.sfxVolume === 'number' ? Math.max(0, Math.min(1, p.sfxVolume)) : 0.85;
        return { musicVolume: mv, sfxVolume: sv };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { musicVolume: 0.78, sfxVolume: 0.85 };
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        AUDIO_SETTINGS_KEY,
        JSON.stringify({
          musicVolume: Math.max(0, Math.min(1, settings.musicVolume)),
          sfxVolume: Math.max(0, Math.min(1, settings.sfxVolume)),
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export interface BiomeMusicProfile {
  label: string;
  stepMs: number;
  bassOffsets: ReadonlyArray<number | null>;
  barBassRoots?: ReadonlyArray<number>;
  arpOffsets: ReadonlyArray<number | null>;
  leadOffsets: ReadonlyArray<number | null>;
  bassPhrases?: ReadonlyArray<ReadonlyArray<number | null>>;
  arpPhrases?: ReadonlyArray<ReadonlyArray<number | null>>;
  leadPhrases?: ReadonlyArray<ReadonlyArray<number | null>>;
  padChords: ReadonlyArray<ReadonlyArray<number>>;
  kickSteps: ReadonlyArray<number>;
  snareSteps: ReadonlyArray<number>;
  hatSteps: ReadonlyArray<number>;
  bassWave: OscillatorType;
  arpWave: OscillatorType;
  leadWave: OscillatorType;
  bassCutoff: number;
  echoMix: number;
  ambientCalm?: boolean;
}

const BIOME_PROFILES: Record<ZoneId, Omit<BiomeMusicProfile, 'stepMs'>> = {
  // 0: THE FALL — Calm nocturnal A minor ambient piano/celesta drift (8 evolving bars, ~25s cycle)
  0: {
    label: 'Subterranean Echo',
    ambientCalm: true,
    barBassRoots: [0, -4, 5, 7, 0, -2, -4, 7],
    bassOffsets: [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, null, null],
    bassPhrases: [
      [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, 4, null],
      [0, null, null, null, null, null, 7, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, 5, null, null, null],
      [0, null, null, null, 7, null, null, null, 12, null, null, null, null, null, 7, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, null, null],
      [0, null, null, null, null, null, 4, null, null, null, 7, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
    ],
    arpOffsets: [12, null, null, 19, null, null, 24, null, null, null, 27, null, null, null, 19, null],
    arpPhrases: [
      [12, null, null, 19, null, null, 24, null, null, null, 27, null, null, null, 19, null],
      [15, null, null, null, 20, null, null, null, 24, null, null, 27, null, null, null, null],
      [17, null, null, 20, null, null, null, null, 24, null, null, null, 31, null, null, null],
      [14, null, null, null, 19, null, null, null, 22, null, null, null, 26, null, null, null],
      [12, null, null, 19, null, null, 26, null, null, null, 24, null, null, 22, null, null],
      [10, null, null, null, 19, null, null, null, 24, null, null, null, 26, null, null, null],
      [15, null, null, 20, null, null, 24, null, null, null, 31, null, null, null, 24, null],
      [14, null, null, null, 19, null, null, null, 24, null, null, null, 19, null, null, null],
    ],
    leadOffsets: [24, null, null, null, null, null, 27, null, null, null, 26, null, null, null, null, null],
    leadPhrases: [
      [24, null, null, null, null, null, 27, null, null, null, 26, null, null, null, null, null],
      [null, null, 24, null, null, null, null, null, 20, null, null, null, 22, null, null, null],
      [24, null, null, null, 29, null, null, null, 27, null, null, null, 26, null, null, null],
      [22, null, null, null, null, null, 19, null, null, null, null, null, null, null, null, null],
      [null, null, 27, null, null, null, 31, null, null, null, 29, null, null, null, 27, null],
      [26, null, null, null, null, null, 24, null, null, null, 22, null, null, null, null, null],
      [24, null, null, null, 27, null, null, null, 31, null, null, null, 29, null, null, null],
      [26, null, null, null, null, null, 24, null, null, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 15, 19, 26],
      [8, 12, 15, 19],
      [5, 8, 12, 19],
      [7, 10, 14, 19],
      [12, 15, 19, 22],
      [10, 14, 19, 22],
      [8, 12, 15, 22],
      [7, 12, 14, 19],
    ],
    kickSteps: [0],
    snareSteps: [],
    hatSteps: [8],
    bassWave: 'sine',
    arpWave: 'sine',
    leadWave: 'triangle',
    bassCutoff: 260,
    echoMix: 0.44,
  },

  // 1: GRAVITY LAB — Slow weightless B Dorian ambient lab drift (8 evolving bars)
  1: {
    label: 'Inversion Lab',
    ambientCalm: true,
    barBassRoots: [0, 5, -2, 7, 0, 3, 5, -2],
    bassOffsets: [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, 12, null],
    bassPhrases: [
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, 12, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, 4, null, null, null],
      [0, null, null, null, 7, null, null, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, 7, null, null, null, 12, null, null, null, null, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
    ],
    arpOffsets: [19, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null, null],
    arpPhrases: [
      [19, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null, null],
      [21, null, null, null, 24, null, null, 29, null, null, null, null, 24, null, null, null],
      [17, null, null, null, 22, null, null, null, 26, null, null, null, 29, null, null, null],
      [19, null, null, null, 22, null, null, null, 26, null, null, null, null, null, null, null],
      [19, null, null, 24, null, null, 27, null, null, null, 31, null, null, null, 26, null],
      [22, null, null, null, 27, null, null, null, 31, null, null, null, 26, null, null, null],
      [21, null, null, null, 24, null, null, null, 29, null, null, 27, null, null, null, null],
      [19, null, null, null, 22, null, null, null, 26, null, null, null, 24, null, null, null],
    ],
    leadOffsets: [null, null, 27, null, null, null, null, null, 31, null, null, null, 29, null, null, null],
    leadPhrases: [
      [null, null, 27, null, null, null, null, null, 31, null, null, null, 29, null, null, null],
      [24, null, null, null, null, null, 26, null, null, null, 27, null, null, null, null, null],
      [null, null, 29, null, null, null, 26, null, null, null, 24, null, null, null, null, null],
      [26, null, null, null, null, null, null, null, 22, null, null, null, 24, null, null, null],
      [27, null, null, null, null, null, 31, null, null, null, 34, null, null, null, 31, null],
      [29, null, null, null, 27, null, null, null, 26, null, null, null, null, null, null, null],
      [null, null, 24, null, null, null, 29, null, null, null, 27, null, null, null, 26, null],
      [24, null, null, null, null, null, null, null, 22, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 15, 19, 22],
      [12, 17, 21, 24],
      [10, 14, 17, 22],
      [7, 10, 14, 19],
      [12, 15, 19, 26],
      [15, 19, 22, 26],
      [17, 21, 24, 27],
      [10, 14, 19, 22],
    ],
    kickSteps: [0, 10],
    snareSteps: [],
    hatSteps: [4, 12],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'sine',
    bassCutoff: 290,
    echoMix: 0.42,
  },

  // 2: FROZEN SECTOR — Ethereal Gmaj7 crystal glass meditation (8 evolving bars)
  2: {
    label: 'Cryo Nocturne',
    ambientCalm: true,
    barBassRoots: [0, -3, 5, 7, 0, 9, 5, 2],
    bassOffsets: [0, null, null, null, null, null, null, null, null, null, 7, null, null, null, null, null],
    bassPhrases: [
      [0, null, null, null, null, null, null, null, null, null, 7, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, 12, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, null, null, 4, null, null, null, 7, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, null, null, 7, null, null, null, null, null],
    ],
    arpOffsets: [24, null, null, null, 31, null, null, null, 35, null, null, null, 38, null, null, null],
    arpPhrases: [
      [24, null, null, null, 31, null, null, null, 35, null, null, null, 38, null, null, null],
      [23, null, null, null, 28, null, null, null, 35, null, null, null, 31, null, null, null],
      [24, null, null, 28, null, null, null, null, 33, null, null, null, 35, null, null, null],
      [26, null, null, null, 31, null, null, null, 33, null, null, null, 38, null, null, null],
      [24, null, null, null, 31, null, null, 36, null, null, null, null, 35, null, null, null],
      [23, null, null, null, 28, null, null, null, 36, null, null, null, 31, null, null, null],
      [24, null, null, null, 29, null, null, null, 33, null, null, null, 36, null, null, null],
      [26, null, null, null, 31, null, null, null, 35, null, null, null, null, null, null, null],
    ],
    leadOffsets: [36, null, null, null, null, null, 35, null, null, null, null, null, 31, null, null, null],
    leadPhrases: [
      [36, null, null, null, null, null, 35, null, null, null, null, null, 31, null, null, null],
      [null, null, 35, null, null, null, null, null, 31, null, null, null, 28, null, null, null],
      [29, null, null, null, null, null, 31, null, null, null, 35, null, null, null, null, null],
      [33, null, null, null, null, null, 31, null, null, null, null, null, null, null, null, null],
      [null, null, 35, null, null, null, 38, null, null, null, 36, null, null, null, 35, null],
      [31, null, null, null, null, null, 28, null, null, null, null, null, 31, null, null, null],
      [33, null, null, null, 36, null, null, null, 35, null, null, null, 31, null, null, null],
      [33, null, null, null, null, null, 31, null, null, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 16, 19, 23],
      [9, 12, 16, 23],
      [12, 17, 21, 23],
      [14, 19, 21, 26],
      [12, 16, 19, 26],
      [9, 14, 16, 23],
      [12, 16, 17, 24],
      [14, 17, 21, 24],
    ],
    kickSteps: [0],
    snareSteps: [],
    hatSteps: [],
    bassWave: 'sine',
    arpWave: 'sine',
    leadWave: 'sine',
    bassCutoff: 240,
    echoMix: 0.48,
  },

  // 3: MAGNETIC CORE — Deep warm F minor resonant pulse (calm low glow, 8 evolving bars)
  3: {
    label: 'Thermal Induction',
    ambientCalm: true,
    barBassRoots: [0, -4, 3, -2, 0, 5, -4, 7],
    bassOffsets: [0, null, null, null, 0, null, null, null, 7, null, null, null, null, null, 5, null],
    bassPhrases: [
      [0, null, null, null, 0, null, null, null, 7, null, null, null, null, null, 5, null],
      [0, null, null, null, null, null, 7, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, 3, null, null, null],
      [0, null, null, null, 7, null, null, null, null, null, 12, null, null, null, 7, null],
      [0, null, null, null, 0, null, null, null, 7, null, null, null, 12, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 5, null, null, null],
      [0, null, null, null, 4, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
    ],
    arpOffsets: [12, null, null, null, 19, null, null, null, 24, null, null, null, 22, null, null, null],
    arpPhrases: [
      [12, null, null, null, 19, null, null, null, 24, null, null, null, 22, null, null, null],
      [15, null, null, null, 20, null, null, null, 27, null, null, null, 24, null, null, null],
      [15, null, null, 19, null, null, 26, null, null, null, 22, null, null, null, null, null],
      [14, null, null, null, 19, null, null, null, 22, null, null, null, 26, null, null, null],
      [12, null, null, null, 19, null, null, 26, null, null, null, null, 24, null, null, null],
      [17, null, null, null, 20, null, null, null, 24, null, null, null, 27, null, null, null],
      [15, null, null, null, 20, null, null, null, 22, null, null, null, 27, null, null, null],
      [14, null, null, null, 19, null, null, null, 24, null, null, null, 19, null, null, null],
    ],
    leadOffsets: [24, null, null, null, null, null, 26, null, null, null, 27, null, null, null, 24, null],
    leadPhrases: [
      [24, null, null, null, null, null, 26, null, null, null, 27, null, null, null, 24, null],
      [null, null, 27, null, null, null, null, null, 26, null, null, null, 24, null, null, null],
      [22, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null, null],
      [22, null, null, null, null, null, 19, null, null, null, null, null, null, null, null, null],
      [24, null, null, null, 27, null, null, null, 31, null, null, null, 29, null, null, null],
      [27, null, null, null, null, null, 26, null, null, null, 24, null, null, null, null, null],
      [null, null, 22, null, null, null, 24, null, null, null, 27, null, null, null, 26, null],
      [24, null, null, null, null, null, 19, null, null, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 15, 19, 22],
      [8, 12, 15, 19],
      [15, 19, 22, 26],
      [10, 14, 19, 22],
      [12, 15, 19, 26],
      [17, 20, 24, 27],
      [8, 12, 15, 22],
      [7, 12, 14, 19],
    ],
    kickSteps: [0, 8],
    snareSteps: [],
    hatSteps: [4, 12],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'triangle',
    bassCutoff: 310,
    echoMix: 0.38,
  },

  // 4: ZERO POINT — Serene Orbital Dock drift in Cmaj7 (8 evolving bars)
  4: {
    label: 'Orbital Horizon',
    ambientCalm: true,
    barBassRoots: [0, 7, -3, 5, 0, 4, 5, 7],
    bassOffsets: [0, null, null, null, null, null, 7, null, null, null, 12, null, null, null, 7, null],
    bassPhrases: [
      [0, null, null, null, null, null, 7, null, null, null, 12, null, null, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, 12, null, null, null],
      [0, null, null, null, 7, null, null, null, 12, null, null, null, null, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 12, null, null, null],
      [0, null, null, null, null, null, 7, null, 12, null, null, null, null, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, 7, null, null, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, null, null, null, null],
    ],
    arpOffsets: [24, null, null, 28, null, null, 31, null, null, null, 35, null, null, null, 31, null],
    arpPhrases: [
      [24, null, null, 28, null, null, 31, null, null, null, 35, null, null, null, 31, null],
      [26, null, null, null, 31, null, null, null, 35, null, null, null, 38, null, null, null],
      [24, null, null, null, 28, null, null, 33, null, null, null, null, 36, null, null, null],
      [24, null, null, null, 29, null, null, null, 33, null, null, null, 36, null, null, null],
      [24, null, null, 28, null, null, 31, null, null, null, 38, null, null, null, 35, null],
      [28, null, null, null, 31, null, null, null, 35, null, null, null, 40, null, null, null],
      [29, null, null, null, 33, null, null, null, 36, null, null, null, 40, null, null, null],
      [26, null, null, null, 31, null, null, null, 35, null, null, null, 31, null, null, null],
    ],
    leadOffsets: [36, null, null, null, null, null, 35, null, null, null, null, null, 31, null, null, null],
    leadPhrases: [
      [36, null, null, null, null, null, 35, null, null, null, null, null, 31, null, null, null],
      [null, null, 31, null, null, null, 33, null, null, null, 35, null, null, null, null, null],
      [36, null, null, null, null, null, 33, null, null, null, null, null, 28, null, null, null],
      [29, null, null, null, 33, null, null, null, 31, null, null, null, null, null, null, null],
      [null, null, 36, null, null, null, 38, null, null, null, 40, null, null, null, 38, null],
      [36, null, null, null, null, null, 35, null, null, null, 31, null, null, null, null, null],
      [33, null, null, null, 36, null, null, null, 35, null, null, null, 31, null, null, null],
      [35, null, null, null, null, null, 36, null, null, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 16, 19, 23],
      [14, 19, 23, 26],
      [12, 16, 21, 24],
      [12, 17, 21, 24],
      [12, 16, 19, 26],
      [16, 19, 23, 28],
      [17, 21, 24, 28],
      [14, 17, 19, 23],
    ],
    kickSteps: [0, 8],
    snareSteps: [],
    hatSteps: [4, 12],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'sine',
    bassCutoff: 300,
    echoMix: 0.44,
  },

  // 5: THE COLLAPSE — Solemn E minor deep space requiem (8 evolving bars)
  5: {
    label: 'The Collapse Spire',
    ambientCalm: true,
    barBassRoots: [0, -4, 5, 7, 0, -2, 3, 7],
    bassOffsets: [0, null, null, null, null, null, 7, null, null, null, null, null, 5, null, null, null],
    bassPhrases: [
      [0, null, null, null, null, null, 7, null, null, null, null, null, 5, null, null, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, 4, null],
      [0, null, null, null, 7, null, null, null, null, null, 12, null, null, null, null, null],
      [0, null, null, null, null, null, 7, null, null, null, null, null, 5, null, null, null],
      [0, null, null, null, null, null, 7, null, 12, null, null, null, null, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
      [0, null, null, null, 7, null, null, null, null, null, 12, null, null, null, 7, null],
      [0, null, null, null, null, null, null, null, 7, null, null, null, null, null, null, null],
    ],
    arpOffsets: [19, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null, null],
    arpPhrases: [
      [19, null, null, null, 24, null, null, null, 27, null, null, null, 26, null, null, null],
      [15, null, null, null, 20, null, null, null, 24, null, null, null, 27, null, null, null],
      [17, null, null, null, 20, null, null, null, 24, null, null, null, 29, null, null, null],
      [14, null, null, null, 19, null, null, null, 22, null, null, null, 26, null, null, null],
      [19, null, null, 24, null, null, 27, null, null, null, 31, null, null, null, 26, null],
      [17, null, null, null, 22, null, null, null, 26, null, null, null, 29, null, null, null],
      [15, null, null, null, 22, null, null, null, 26, null, null, null, 31, null, null, null],
      [14, null, null, null, 19, null, null, null, 24, null, null, null, 19, null, null, null],
    ],
    leadOffsets: [24, null, null, null, null, null, 27, null, null, null, 26, null, null, null, 24, null],
    leadPhrases: [
      [24, null, null, null, null, null, 27, null, null, null, 26, null, null, null, 24, null],
      [null, null, 20, null, null, null, 24, null, null, null, 27, null, null, null, null, null],
      [29, null, null, null, null, null, 27, null, null, null, 26, null, null, null, 24, null],
      [22, null, null, null, null, null, 19, null, null, null, null, null, null, null, null, null],
      [null, null, 27, null, null, null, 31, null, null, null, 32, null, null, null, 31, null],
      [29, null, null, null, null, null, 27, null, null, null, 26, null, null, null, null, null],
      [24, null, null, null, 27, null, null, null, 31, null, null, null, 27, null, null, null],
      [26, null, null, null, null, null, 24, null, null, null, null, null, null, null, null, null],
    ],
    padChords: [
      [12, 15, 19, 22],
      [8, 12, 15, 19],
      [5, 8, 12, 19],
      [7, 10, 14, 19],
      [12, 15, 19, 26],
      [10, 14, 19, 22],
      [15, 19, 22, 26],
      [7, 12, 14, 19],
    ],
    kickSteps: [0, 8],
    snareSteps: [],
    hatSteps: [4, 12],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'triangle',
    bassCutoff: 320,
    echoMix: 0.42,
  },
};

export function getBiomeMusicProfile(
  zone: ZoneId,
  bossMode = false,
  bossOverdrive = false
): BiomeMusicProfile {
  const theme = ZONES[zone];
  const baseStepMs = Math.min(200, Math.round(theme.bpmMs * 0.72));
  if (bossMode) {
    return {
      label: bossOverdrive ? 'Sentinel Prime — Overdrive' : 'Sentinel Prime — Sovereign Core',
      stepMs: bossOverdrive ? 114 : 128,
      barBassRoots: [0, 1, 3, 7],
      bassOffsets: [0, 0, 12, 0, 0, 0, 12, 0, 7, 7, 12, 7, 5, 3, 1, 0],
      arpOffsets: [24, 27, 31, 36, 25, 29, 32, 37, 27, 31, 34, 39, 26, 31, 34, 38],
      leadOffsets: [36, null, 37, 36, 31, null, 36, 37, 39, null, 37, 36, 34, 31, 27, 26],
      padChords: [
        [12, 15, 19],
        [13, 17, 20],
        [15, 19, 22],
        [14, 19, 22],
      ],
      kickSteps: [0, 3, 6, 8, 11, 14],
      snareSteps: [4, 12, 15],
      hatSteps: [1, 2, 5, 7, 9, 10, 13],
      bassWave: 'sawtooth',
      arpWave: 'triangle',
      leadWave: 'sawtooth',
      bassCutoff: bossOverdrive ? 820 : 660,
      echoMix: 0.25,
      ambientCalm: false,
    };
  }
  const p = BIOME_PROFILES[zone] ?? BIOME_PROFILES[0];
  return {
    ...p,
    stepMs: baseStepMs,
  };
}

export class GravityAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicDryBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicEchoSend: GainNode | null = null;
  private musicDelay: DelayNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private thrusterGain: GainNode | null = null;
  private thrusterFilter: BiquadFilterNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private zone: ZoneId = 4;
  private bossMode = false;
  private bossOverdrive = false;
  private slowTimeActive = false;
  public muted = false;
  public musicVolume: number = loadAudioSettings().musicVolume;
  public sfxVolume: number = loadAudioSettings().sfxVolume;
  private musicPaused = false;
  private ready = false;
  private lastTypeTickAt = 0;

  private midiHz(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  public init(): void {
    if (typeof window === 'undefined') return;
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -13;
      comp.ratio.value = 5.5;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.78;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.28 * this.musicVolume;

      this.musicDryBus = this.ctx.createGain();
      this.musicDryBus.gain.value = 1;

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = this.slowTimeActive ? 680 : 18000;
      this.musicFilter.Q.value = 0.85;

      // Lush chamber feedback delay ONLY for melodic voices (arp, lead, pads), keeping bass & kick punchy!
      const musicDelay = this.ctx.createDelay(0.8);
      musicDelay.delayTime.value = 0.39;
      this.musicDelay = musicDelay;
      const musicEchoLPF = this.ctx.createBiquadFilter();
      musicEchoLPF.type = 'lowpass';
      musicEchoLPF.frequency.value = 1750;
      const musicEchoFb = this.ctx.createGain();
      musicEchoFb.gain.value = 0.34;
      const musicEchoOut = this.ctx.createGain();
      musicEchoOut.gain.value = 0.32;

      this.musicEchoSend = this.ctx.createGain();
      this.musicEchoSend.gain.value = 1;

      // Melodic bus feeds dry path AND chamber delay, BOTH converging into musicBus -> musicFilter -> comp
      // so musicVolume & Slow-Time filter control dry + wet echo seamlessly, while kick/bass stay crisp on musicDryBus!
      this.musicDryBus.connect(this.musicBus);
      this.musicEchoSend.connect(this.musicBus);
      this.musicEchoSend.connect(musicDelay);
      musicDelay.connect(musicEchoLPF);
      musicEchoLPF.connect(musicEchoFb);
      musicEchoFb.connect(musicDelay);
      musicEchoLPF.connect(musicEchoOut);
      musicEchoOut.connect(this.musicBus);

      this.musicBus.connect(this.musicFilter);
      this.musicFilter.connect(comp);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.62 * this.sfxVolume;

      // Subtle short spatial reflection on SFX (gives shards/crystals depth without blurring punches)
      const sfxDelay = this.ctx.createDelay(0.3);
      sfxDelay.delayTime.value = 0.125;
      const sfxEchoLPF = this.ctx.createBiquadFilter();
      sfxEchoLPF.type = 'lowpass';
      sfxEchoLPF.frequency.value = 2800;
      const sfxEchoGain = this.ctx.createGain();
      sfxEchoGain.gain.value = 0.13;

      this.sfxBus.connect(comp);
      this.sfxBus.connect(sfxDelay);
      sfxDelay.connect(sfxEchoLPF);
      sfxEchoLPF.connect(sfxEchoGain);
      sfxEchoGain.connect(comp);

      comp.connect(this.master);
      this.master.connect(this.ctx.destination);

      // Shared 1.6s white noise buffer reused across ALL noise SFX, drums & Zero-G thruster
      const noiseLen = Math.floor(this.ctx.sampleRate * 1.6);
      const nBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = nBuf;

      // Continuous bandpass noise loop for Zero-G Thruster
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = nBuf;
      nSrc.loop = true;

      this.thrusterFilter = this.ctx.createBiquadFilter();
      this.thrusterFilter.type = 'bandpass';
      this.thrusterFilter.frequency.value = 460;
      this.thrusterFilter.Q.value = 1.6;

      this.thrusterGain = this.ctx.createGain();
      this.thrusterGain.gain.value = 0;

      nSrc.connect(this.thrusterFilter);
      this.thrusterFilter.connect(this.thrusterGain);
      this.thrusterGain.connect(this.sfxBus);
      nSrc.start();

      this.ready = true;
      this.startSequencer();
    } catch {
      // Headless / blocked audio context gracefully ignored
    }
  }

  public setZone(zone: ZoneId): void {
    if (this.zone === zone) return;
    this.zone = zone;
    if (this.ready && !this.bossMode) this.startSequencer();
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = Math.max(0, Math.min(1, v));
    saveAudioSettings({ musicVolume: this.musicVolume, sfxVolume: this.sfxVolume });
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(0.28 * this.musicVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    saveAudioSettings({ musicVolume: this.musicVolume, sfxVolume: this.sfxVolume });
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(0.62 * this.sfxVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setGameplayState(slowTimeActive: boolean, bossActive: boolean, bossOverdrive = false): void {
    if (this.slowTimeActive !== slowTimeActive) {
      this.slowTimeActive = slowTimeActive;
      if (this.musicFilter && this.ctx) {
        this.musicFilter.frequency.setTargetAtTime(
          slowTimeActive ? 680 : 18000,
          this.ctx.currentTime,
          slowTimeActive ? 0.08 : 0.16
        );
      }
    }
    if (this.bossMode !== bossActive || (bossActive && this.bossOverdrive !== bossOverdrive)) {
      this.bossMode = bossActive;
      this.bossOverdrive = bossOverdrive;
      if (this.ready) this.startSequencer();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.78, this.ctx.currentTime, 0.04);
    }
  }

  public setMusicPaused(paused: boolean): void {
    this.musicPaused = paused;
    if (paused) this.setThrusterHum(false);
  }

  public setThrusterHum(active: boolean): void {
    if (!this.ctx || !this.thrusterGain || !this.thrusterFilter) return;
    const now = this.ctx.currentTime;
    const on = active && !this.muted && !this.musicPaused;
    this.thrusterGain.gain.setTargetAtTime(on ? 0.14 : 0, now, 0.05);
    this.thrusterFilter.frequency.setTargetAtTime(on ? 540 : 320, now, 0.06);
  }

  private startSequencer(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.step = 0;
    const theme = ZONES[this.zone];
    const prof = getBiomeMusicProfile(this.zone, this.bossMode, this.bossOverdrive);
    const root = this.bossMode ? 40 : theme.midiRoot;
    const calm = Boolean(prof.ambientCalm && !this.bossMode);

    if (this.musicDelay && this.ctx) {
      this.musicDelay.delayTime.setTargetAtTime(calm ? (prof.stepMs * 2) / 1000 : 0.26, this.ctx.currentTime, 0.05);
    }

    this.timer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.musicPaused || this.musicVolume <= 0.005) {
        return;
      }
      const now = this.ctx.currentTime;
      const stepIdx = this.step % 16;
      const barIdx = Math.floor(this.step / 16) % prof.padChords.length;
      const barRootShift = prof.barBassRoots?.[barIdx] ?? 0;
      const dryDest = this.musicDryBus ?? this.musicBus!;
      const wetDest = this.musicEchoSend ?? this.musicBus!;

      const bassBar = prof.bassPhrases?.[barIdx % prof.bassPhrases.length] ?? prof.bassOffsets;
      const arpBar = prof.arpPhrases?.[barIdx % prof.arpPhrases.length] ?? prof.arpOffsets;
      const leadBar = prof.leadPhrases?.[barIdx % prof.leadPhrases.length] ?? prof.leadOffsets;

      // 1. Sub / Warm Bass Voice (long slow swells in calm exploration, tight pulse in boss mode)
      const bassOff = bassBar[stepIdx];
      if (bassOff !== null && bassOff !== undefined) {
        const bOsc = this.ctx.createOscillator();
        const bFlt = this.ctx.createBiquadFilter();
        const bG = this.ctx.createGain();
        bOsc.type = prof.bassWave;
        bOsc.frequency.setValueAtTime(this.midiHz(root + barRootShift + bassOff), now);
        bFlt.type = 'lowpass';
        const bassDur = calm ? 0.92 : 0.18;
        bFlt.frequency.setValueAtTime(prof.bassCutoff, now);
        bFlt.frequency.exponentialRampToValueAtTime(Math.max(105, prof.bassCutoff * (calm ? 0.55 : 0.34)), now + bassDur);
        bG.gain.setValueAtTime(0.001, now);
        bG.gain.linearRampToValueAtTime(calm ? 0.16 : 0.22, now + (calm ? 0.055 : 0.012));
        bG.gain.exponentialRampToValueAtTime(0.001, now + bassDur);
        bOsc.connect(bFlt);
        bFlt.connect(bG);
        bG.connect(dryDest);
        bOsc.start(now);
        bOsc.stop(now + bassDur + 0.04);
      }

      // 2. Delicate Crystalline Harp / Bell Voice (sparse echoing droplets in calm mode)
      const arpOff = arpBar[stepIdx];
      if (arpOff !== null && arpOff !== undefined) {
        const aOsc = this.ctx.createOscillator();
        const aFlt = this.ctx.createBiquadFilter();
        const aG = this.ctx.createGain();
        aOsc.type = prof.arpWave;
        aOsc.frequency.setValueAtTime(this.midiHz(root + arpOff), now);
        aFlt.type = 'lowpass';
        aFlt.frequency.value = calm ? 2200 : 3400;
        const arpDur = calm ? 0.62 : 0.15;
        aG.gain.setValueAtTime(0.001, now);
        aG.gain.linearRampToValueAtTime(calm ? 0.052 : 0.068, now + (calm ? 0.028 : 0.01));
        aG.gain.exponentialRampToValueAtTime(0.001, now + arpDur);
        aOsc.connect(aFlt);
        aFlt.connect(aG);
        aG.connect(wetDest);
        aOsc.start(now);
        aOsc.stop(now + arpDur + 0.04);
      }

      // 3. Slow Lyrical Melodic Lead (8-bar breathing motif with long warm sustain)
      const leadOff = leadBar[stepIdx];
      if (leadOff !== null && leadOff !== undefined) {
        const lOsc = this.ctx.createOscillator();
        const lFlt = this.ctx.createBiquadFilter();
        const lG = this.ctx.createGain();
        lOsc.type = prof.leadWave;
        lOsc.frequency.setValueAtTime(this.midiHz(root + leadOff), now);
        lFlt.type = 'lowpass';
        lFlt.frequency.value = this.bossMode ? 2600 : 1450;
        const leadDur = calm ? 1.12 : 0.34;
        lG.gain.setValueAtTime(0.001, now);
        lG.gain.linearRampToValueAtTime(this.bossMode ? 0.088 : 0.062, now + (calm ? 0.065 : 0.018));
        lG.gain.exponentialRampToValueAtTime(0.001, now + leadDur);
        lOsc.connect(lFlt);
        lFlt.connect(lG);
        lG.connect(wetDest);
        lOsc.start(now);
        lOsc.stop(now + leadDur + 0.05);
      }

      // 4. Rhythm Kit (gentle sparse heartbeat pulse in calm exploration, driving kit in boss)
      if (prof.kickSteps.includes(stepIdx)) this.kick(now);
      if (prof.snareSteps.includes(stepIdx)) this.snare(now);
      if (prof.hatSteps.includes(stepIdx)) this.hat(now);

      // 5. Lush Slow-Blooming Atmospheric Pad Chord on bar downbeats
      if (stepIdx === 0) {
        const chord = prof.padChords[barIdx];
        const padAtk = calm ? 0.65 : 0.34;
        const padDur = calm ? 3.2 : 1.85;
        for (const off of chord) {
          const pOsc = this.ctx.createOscillator();
          const pFlt = this.ctx.createBiquadFilter();
          const pG = this.ctx.createGain();
          pOsc.type = calm ? 'sine' : 'triangle';
          pOsc.detune.value = (off % 2 === 0 ? 1 : -1) * (calm ? 4 : 5);
          pOsc.frequency.setValueAtTime(this.midiHz(root + off), now);
          pFlt.type = 'lowpass';
          pFlt.frequency.value = calm ? 1250 : 2400;
          pG.gain.setValueAtTime(0.001, now);
          pG.gain.linearRampToValueAtTime(this.bossMode ? 0.028 : 0.036, now + padAtk);
          pG.gain.exponentialRampToValueAtTime(0.001, now + padDur);
          pOsc.connect(pFlt);
          pFlt.connect(pG);
          pG.connect(wetDest);
          pOsc.start(now);
          pOsc.stop(now + padDur + 0.08);
        }
      }
      this.step++;
    }, prof.stepMs);
  }

  private kick(now: number): void {
    const dest = this.musicDryBus ?? this.musicBus;
    if (!this.ctx || !dest) return;
    try {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.bossMode ? 118 : 78, now);
      osc.frequency.exponentialRampToValueAtTime(this.bossMode ? 42 : 34, now + (this.bossMode ? 0.12 : 0.18));
      g.gain.setValueAtTime(this.bossMode ? 0.25 : 0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (this.bossMode ? 0.14 : 0.2));
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + (this.bossMode ? 0.15 : 0.22));
    } catch {
      // Ignore
    }
  }

  private snare(now: number): void {
    const dest = this.musicDryBus ?? this.musicBus;
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = 1850;
      flt.Q.value = 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(this.bossMode ? 0.072 : 0.046, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      src.connect(flt);
      flt.connect(g);
      g.connect(dest);
      src.start(now, Math.random() * 0.4, 0.095);
    } catch {
      // Ignore
    }
  }

  private hat(now: number): void {
    const dest = this.musicDryBus ?? this.musicBus;
    if (!this.ctx || !dest || !this.noiseBuffer) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = this.bossMode ? 'highpass' : 'bandpass';
      flt.frequency.value = this.bossMode ? 6800 : 3200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(this.bossMode ? 0.03 : 0.011, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + (this.bossMode ? 0.026 : 0.055));
      src.connect(flt);
      flt.connect(g);
      g.connect(dest);
      src.start(now, Math.random() * 0.5, this.bossMode ? 0.032 : 0.06);
    } catch {
      // Ignore
    }
  }

  private tone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.14,
    delay = 0,
    jitter = true
  ): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    try {
      const p = jitter ? 0.94 + Math.random() * 0.12 : 1;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0 * p, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1 * p), now + dur);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(0.006, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch {
      // Ignore
    }
  }

  private noise(dur = 0.15, vol = 0.14, freq = 1000): void {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.sfxBus);
      src.start(now, Math.random() * Math.max(0.05, 1.4 - dur), dur + 0.01);
    } catch {
      // Ignore
    }
  }

  public jump(): void {
    this.tone(220, 620, 0.11, 'triangle', 0.13);
    this.tone(440, 920, 0.07, 'sine', 0.06, 0.015);
  }

  /** Material-responsive footsteps synced to Nova's run stride */
  public footstep(material: FootstepMaterial = 'metal'): void {
    switch (material) {
      case 'ice':
      case 'water_ice': {
        const base = material === 'water_ice' ? 1140 : 1380;
        this.tone(base, base * 0.72, 0.042, 'sine', 0.055);
        this.tone(base * 1.65, base * 1.15, 0.03, 'triangle', 0.045, 0.008);
        this.noise(0.036, 0.055, material === 'water_ice' ? 3600 : 4500);
        break;
      }
      case 'sticky':
        this.tone(110, 235, 0.055, 'sine', 0.07);
        this.noise(0.042, 0.045, 620);
        break;
      case 'conveyor':
        this.tone(240, 125, 0.038, 'triangle', 0.065);
        this.tone(580, 390, 0.025, 'sine', 0.04, 0.006);
        this.noise(0.028, 0.04, 1300);
        break;
      case 'bridge':
        this.tone(290, 145, 0.055, 'triangle', 0.075);
        this.tone(580, 440, 0.045, 'sine', 0.045, 0.005);
        this.noise(0.025, 0.025, 1650);
        break;
      case 'crumble':
        this.tone(135, 62, 0.05, 'sine', 0.075);
        this.noise(0.048, 0.06, 820);
        break;
      case 'hover':
        this.tone(330, 165, 0.048, 'sine', 0.065);
        this.tone(660, 495, 0.032, 'triangle', 0.038, 0.006);
        break;
      case 'crate':
        this.tone(150, 64, 0.054, 'triangle', 0.08);
        this.tone(270, 150, 0.036, 'sine', 0.045, 0.004);
        break;
      case 'metal':
      default:
        this.tone(175, 74, 0.045, 'triangle', 0.07);
        this.noise(0.026, 0.032, 2100);
        break;
    }
  }

  public land(material: FootstepMaterial = 'metal'): void {
    switch (material) {
      case 'ice':
      case 'water_ice':
        this.tone(220, 78, 0.08, 'sine', 0.1);
        this.tone(1280, 780, 0.055, 'triangle', 0.06, 0.008);
        this.noise(0.05, 0.065, 3800);
        break;
      case 'sticky':
        this.tone(95, 195, 0.09, 'sine', 0.11);
        this.noise(0.06, 0.055, 520);
        break;
      case 'bridge':
        this.tone(210, 88, 0.1, 'triangle', 0.11);
        this.tone(420, 290, 0.075, 'sine', 0.06, 0.01);
        break;
      case 'crumble':
        this.tone(115, 44, 0.095, 'sine', 0.12);
        this.noise(0.075, 0.08, 760);
        break;
      case 'hover':
        this.tone(250, 110, 0.085, 'sine', 0.11);
        this.tone(500, 340, 0.06, 'triangle', 0.05, 0.01);
        break;
      case 'crate':
        this.tone(140, 52, 0.095, 'triangle', 0.12);
        this.tone(240, 115, 0.06, 'sine', 0.055);
        break;
      case 'conveyor':
        this.tone(170, 68, 0.08, 'triangle', 0.11);
        this.noise(0.04, 0.05, 1250);
        break;
      case 'metal':
      default:
        this.tone(132, 48, 0.08, 'sine', 0.11);
        this.noise(0.032, 0.036, 680);
        break;
    }
  }

  public bounce(): void {
    this.tone(260, 880, 0.16, 'triangle', 0.15, 0, false);
    this.tone(520, 1180, 0.14, 'sine', 0.1, 0.03, false);
  }
  public flip(up: boolean): void {
    this.tone(up ? 280 : 660, up ? 780 : 210, 0.18, 'sine', 0.14);
    this.tone(up ? 560 : 990, up ? 1120 : 390, 0.16, 'triangle', 0.07, 0.02);
  }
  public dash(): void {
    this.tone(200, 58, 0.11, 'sine', 0.15);
    this.tone(540, 220, 0.12, 'triangle', 0.11);
    this.noise(0.14, 0.12, 1800);
  }
  public freeze(): void {
    // Crisp crystalline Zelda Ice Arrow shimmer
    this.tone(1046.5, 1567.98, 0.16, 'sine', 0.12, 0, false);
    this.tone(1567.98, 2093.0, 0.22, 'triangle', 0.09, 0.035, false);
    this.noise(0.09, 0.06, 4100);
  }
  public turretFire(): void {
    this.tone(760, 260, 0.11, 'sawtooth', 0.1);
  }
  public blinkerPing(): void { this.tone(980, 1420, 0.11, 'sine', 0.07); }
  public blinkerWarp(): void {
    this.tone(420, 1280, 0.16, 'triangle', 0.11);
    this.tone(840, 320, 0.14, 'sine', 0.08, 0.04);
  }
  public destroy(): void {
    this.tone(220, 48, 0.24, 'square', 0.17);
    this.noise(0.22, 0.18, 850);
  }
  public powerUp(): void {
    // Heroic 4-note Nintendo / Zelda "Item Get!" crystalline fanfare (D5 - F#5 - A5 - D6)
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((f, i) => {
      const delay = i * 0.075;
      const dur = i === notes.length - 1 ? 0.36 : 0.13;
      this.tone(f, f * 1.01, dur, 'triangle', 0.14, delay, false);
      this.tone(f * 2, f * 2.01, dur * 0.9, 'sine', 0.08, delay + 0.01, false);
    });
  }
  public plateDock(): void {
    // Crisp mechanical lock + Nintendo switch confirmation chime
    this.tone(210, 95, 0.06, 'triangle', 0.12, 0, false);
    this.tone(659.25, 659.25, 0.11, 'triangle', 0.13, 0.025, false);
    this.tone(987.77, 1318.51, 0.18, 'sine', 0.12, 0.085, false);
  }
  public keyPickup(): void {
    // Zelda Small Key crystalline bell cascade (F#5 -> A5 -> D6 -> F#6)
    this.tone(739.99, 739.99, 0.1, 'sine', 0.14, 0, false);
    this.tone(880.0, 880.0, 0.11, 'triangle', 0.13, 0.055, false);
    this.tone(1174.66, 1174.66, 0.14, 'sine', 0.13, 0.11, false);
    this.tone(1479.98, 1488.0, 0.24, 'sine', 0.11, 0.165, false);
  }
  public keyFly(): void {
    // Shimmering key flight arc toward keyhole medallion
    this.tone(880, 1480, 0.24, 'sine', 0.11, 0, false);
    this.tone(1318.5, 2093.0, 0.22, 'triangle', 0.085, 0.05, false);
  }
  public keyLockTurn(): void {
    // Brass key insertion click + mechanical double-tumbler twist inside the lock
    this.noise(0.032, 0.095, 3400);
    this.tone(1320, 960, 0.045, 'triangle', 0.13, 0.015, false);
    this.tone(310, 135, 0.085, 'square', 0.11, 0.16, false);
    this.tone(1568, 1975.5, 0.095, 'sine', 0.11, 0.175, false);
  }
  public doorOpen(): void {
    // Heavy pneumatic vault unlatch + metallic slide + crystalline unlock fanfare
    this.tone(135, 46, 0.38, 'triangle', 0.17, 0, false);
    this.tone(185, 340, 0.44, 'sine', 0.085, 0.06, false);
    this.noise(0.52, 0.095, 760);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const d = 0.08 + i * 0.09;
      this.tone(f, f * 1.005, i === 3 ? 0.38 : 0.14, 'sine', 0.11, d, false);
      this.tone(f * 1.5, f * 1.508, i === 3 ? 0.3 : 0.11, 'triangle', 0.06, d + 0.015, false);
    });
  }
  public powerSwitch(isOn: boolean): void {
    // Crisp tactile toggle switch lever snap + electrical relay engagement
    this.noise(0.026, 0.13, isOn ? 2500 : 1650);
    this.tone(isOn ? 260 : 440, isOn ? 560 : 185, 0.05, 'triangle', 0.16, 0, false);
    this.tone(isOn ? 880 : 330, isOn ? 1174.66 : 220, 0.095, 'sine', 0.11, 0.026, false);
    if (isOn) {
      this.tone(1318.51, 1567.98, 0.075, 'sine', 0.065, 0.055, false);
    }
  }
  public gateOpen(opening = true): void {
    if (opening) {
      this.tone(329.63, 659.25, 0.16, 'sine', 0.095, 0, false);
      this.tone(659.25, 987.77, 0.2, 'triangle', 0.075, 0.05, false);
      this.noise(0.11, 0.045, 1950);
    } else {
      this.tone(440, 196, 0.14, 'triangle', 0.08, 0, false);
      this.noise(0.08, 0.04, 980);
    }
  }
  public bridgeDeploy(): void {
    [587.33, 880, 1174.66].forEach((f, i) =>
      this.tone(f, f * 1.01, 0.16, 'sine', 0.075, i * 0.042, false)
    );
  }
  public bulletBlock(): void {
    // Crisp alloy/hover-plate shield ricochet ping
    this.tone(940, 420, 0.075, 'triangle', 0.11);
    this.tone(1760, 1120, 0.055, 'sine', 0.07, 0.01);
    this.noise(0.032, 0.045, 2900);
  }
  public shard(mega = false, comboIdx = 0): void {
    if (mega) {
      [783.99, 987.77, 1318.51, 1567.98].forEach((f, i) => {
        this.tone(f, f * 1.01, i === 3 ? 0.32 : 0.14, 'sine', 0.13, i * 0.052, false);
        this.tone(f * 2, f * 2.01, 0.14, 'triangle', 0.07, i * 0.052 + 0.01, false);
      });
      return;
    }
    const scale = [1174.66, 1318.51, 1479.98, 1760.0, 1975.53, 2349.32];
    const base = scale[Math.max(0, Math.min(scale.length - 1, comboIdx))];
    // Crisp Rupee-inspired double crystalline ping + soft shimmer echo
    this.tone(base, base * 1.005, 0.1, 'sine', 0.125, 0, false);
    this.tone(base * 1.5, base * 1.505, 0.16, 'triangle', 0.095, 0.042, false);
    this.tone(base * 2, base * 2.01, 0.14, 'sine', 0.045, 0.075, false);
  }
  public checkpoint(): void {
    // Crisp Sheikah / Zelda crystalline sync chime
    [587.33, 880, 1174.66, 1479.98].forEach((f, i) => {
      this.tone(f, f * 1.008, i === 3 ? 0.32 : 0.16, 'sine', 0.12, i * 0.055, false);
      this.tone(f * 1.5, f * 1.51, 0.14, 'triangle', 0.06, i * 0.055 + 0.01, false);
    });
  }
  public celesteDeath(): void {
    // Punchy scatter pop + sub-bass drop + 3 crystalline burst sparkles
    this.tone(240, 62, 0.22, 'sawtooth', 0.17);
    this.noise(0.14, 0.15, 1400);
    this.tone(720, 320, 0.09, 'triangle', 0.1, 0.02, false);
    this.tone(540, 210, 0.1, 'sine', 0.09, 0.06, false);
  }
  public celesteReform(): void {
    // Rapid orb-reassembly shimmer into crisp snap
    this.tone(440, 880, 0.11, 'sine', 0.11, 0, false);
    this.tone(660, 1320, 0.12, 'triangle', 0.1, 0.05, false);
    this.tone(987.77, 1480, 0.09, 'sine', 0.11, 0.11, false);
  }
  public fastTravelWarp(): void {
    // Breath of the Wild inspired Sheikah teleport harp cascade
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this.tone(f, f * 1.03, 0.24, 'sine', 0.11, i * 0.048, false)
    );
    this.noise(0.22, 0.06, 2400);
  }
  public portalWarp(isCyan: boolean): void {
    const base = isCyan ? 523.25 : 440;
    this.tone(base, base * 2.0, 0.22, 'sine', 0.13, 0, false);
    this.tone(base * 1.5, base * 0.75, 0.22, 'triangle', 0.1, 0.035, false);
    this.tone(base * 2.5, base * 3.0, 0.18, 'sine', 0.06, 0.07, false);
    this.noise(0.11, 0.07, isCyan ? 2600 : 1900);
  }
  public switchBlock(isOn: boolean): void {
    const f0 = isOn ? 587.33 : 659.25;
    const f1 = isOn ? 1174.66 : 392.0;
    this.tone(f0, f1, 0.12, 'triangle', 0.14, 0, false);
    this.tone(f1, f1 * 1.12, 0.16, 'sine', 0.1, 0.045, false);
  }
  public hurt(): void {
    this.tone(280, 72, 0.24, 'sawtooth', 0.18);
    this.noise(0.18, 0.16, 480);
  }
  public victory(): void {
    [523.25, 659.25, 739.99, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, f * 1.01, 0.32, 'triangle', 0.14, i * 0.085, false)
    );
  }
  public editorPlace(): void { this.tone(420, 560, 0.05, 'triangle', 0.08); }
  public editorErase(): void { this.tone(280, 180, 0.05, 'sine', 0.07); }
  public tubeRotate(): void {
    this.tone(360, 540, 0.08, 'triangle', 0.12);
    this.tone(720, 960, 0.09, 'sine', 0.09, 0.03);
  }
  public slowTime(): void {
    this.tone(540, 150, 0.36, 'sine', 0.16, 0, false);
    this.tone(820, 260, 0.3, 'triangle', 0.11, 0.05, false);
  }
  public magnetPulse(attract: boolean): void {
    this.tone(attract ? 210 : 420, attract ? 410 : 180, 0.12, 'sine', 0.09);
  }
  public airJump(): void {
    this.tone(320, 740, 0.13, 'triangle', 0.14);
    this.noise(0.08, 0.08, 1900);
  }
  public alarmPing(): void {
    this.tone(1180, 1680, 0.12, 'sine', 0.1, 0, false);
  }
  public alarmWave(): void {
    this.tone(680, 260, 0.28, 'sawtooth', 0.11);
    this.tone(1040, 520, 0.24, 'triangle', 0.09, 0.05);
  }
  public magnetPull(): void {
    this.tone(180, 340, 0.16, 'sine', 0.09);
  }
  public magnetRepulse(): void {
    this.tone(520, 120, 0.24, 'sawtooth', 0.15);
    this.noise(0.16, 0.12, 1400);
  }
  public mantaBreach(): void {
    this.tone(240, 680, 0.2, 'triangle', 0.14);
    this.noise(0.22, 0.14, 2200);
  }
  public bossBeam(): void {
    this.tone(150, 480, 0.42, 'sawtooth', 0.16, 0, false);
    this.noise(0.35, 0.14, 1200);
  }
  public bossSlam(): void {
    this.tone(190, 42, 0.34, 'square', 0.2, 0, false);
    this.noise(0.28, 0.18, 620);
  }
  public bossHit(): void {
    this.tone(420, 110, 0.24, 'square', 0.18);
    this.tone(880, 1320, 0.18, 'triangle', 0.12, 0.04);
  }
  public tubeGrab(): void {
    this.tone(280, 560, 0.11, 'sine', 0.13);
    this.tone(560, 740, 0.08, 'triangle', 0.09, 0.04);
  }
  public tubeSnap(): void {
    this.tone(480, 240, 0.08, 'triangle', 0.14);
    this.tone(660, 1020, 0.12, 'sine', 0.11, 0.03);
  }
  public cutterArm(): void {
    this.tone(360, 1180, 0.24, 'sawtooth', 0.1);
  }
  public cutterSlash(): void {
    this.tone(920, 220, 0.22, 'sawtooth', 0.14);
    this.noise(0.18, 0.14, 2400);
  }
  public lensAlign(): void {
    this.tone(1120, 1640, 0.16, 'sine', 0.09);
    this.tone(1640, 2080, 0.12, 'triangle', 0.07, 0.06);
  }
  public lensFire(): void {
    this.tone(1420, 480, 0.32, 'sawtooth', 0.13);
    this.noise(0.24, 0.11, 3100);
  }
  public coilTension(): void {
    this.tone(240, 560, 0.26, 'triangle', 0.11);
  }
  public coilStrike(): void {
    this.tone(740, 180, 0.2, 'sawtooth', 0.15);
    this.noise(0.16, 0.13, 1900);
  }
  public coilAnchor(): void {
    this.tone(190, 62, 0.18, 'square', 0.16);
    this.tone(540, 880, 0.12, 'sine', 0.09, 0.04);
  }
  public armoredParry(): void {
    this.tone(860, 1320, 0.1, 'triangle', 0.13);
    this.tone(420, 260, 0.12, 'square', 0.09, 0.02);
  }
  public tetherScissor(): void {
    this.tone(440, 960, 0.22, 'sawtooth', 0.09);
  }
  public tetherSlice(): void {
    this.tone(1120, 260, 0.24, 'sawtooth', 0.14);
    this.noise(0.18, 0.13, 2600);
  }
  public tetherCut(): void {
    this.tone(620, 1520, 0.16, 'triangle', 0.15);
    this.tone(1520, 340, 0.14, 'sine', 0.12, 0.05);
    this.noise(0.14, 0.11, 3200);
  }
  public latticeRelayJump(): void {
    this.tone(760, 1480, 0.12, 'sine', 0.09);
  }
  public latticeShift(): void {
    this.tone(320, 620, 0.18, 'triangle', 0.1);
  }
  public latticeShatter(): void {
    this.tone(880, 1760, 0.14, 'triangle', 0.14);
    this.tone(420, 140, 0.22, 'square', 0.14, 0.03);
    this.noise(0.16, 0.13, 2800);
  }
  public horizonSlingshot(): void {
    this.tone(320, 1280, 0.22, 'sine', 0.15);
    this.tone(640, 1920, 0.18, 'triangle', 0.11, 0.04);
  }
  public horizonTide(): void {
    this.tone(540, 220, 0.26, 'sawtooth', 0.12);
    this.noise(0.2, 0.1, 1800);
  }
  public horizonInvert(): void {
    this.tone(220, 740, 0.28, 'sine', 0.11);
    this.tone(740, 180, 0.22, 'triangle', 0.09, 0.08);
  }
  public horizonCrit(): void {
    this.tone(920, 1840, 0.18, 'triangle', 0.15);
    this.tone(280, 88, 0.26, 'square', 0.16, 0.03);
  }
  // Unit V-18 Pendulum SFX
  public pendulumZenith(): void {
    this.tone(135, 580, 0.38, 'sawtooth', 0.075);
    this.tone(270, 1180, 0.34, 'triangle', 0.06, 0.02);
    this.noise(0.28, 0.05, 1600);
  }
  public pendulumWhip(): void {
    this.tone(640, 125, 0.24, 'sawtooth', 0.14);
    this.tone(1680, 520, 0.16, 'triangle', 0.08, 0.01);
    this.noise(0.26, 0.18, 2200);
  }
  public pendulumNadir(): void {
    this.tone(138, 28, 0.3, 'sine', 0.24);
    this.tone(240, 48, 0.18, 'triangle', 0.12);
    this.noise(0.18, 0.16, 820);
  }
  public pendulumClutch(): void {
    this.tone(620, 240, 0.08, 'triangle', 0.11);
    this.tone(1240, 880, 0.1, 'sine', 0.07, 0.02);
    this.noise(0.32, 0.07, 2900);
  }
  public pendulumPerturb(): void {
    this.tone(380, 210, 0.14, 'sine', 0.11);
    this.tone(760, 1140, 0.12, 'triangle', 0.07, 0.02);
  }
  public pendulumCrit(): void {
    this.tone(168, 28, 0.32, 'sine', 0.28);
    this.tone(1780, 620, 0.2, 'triangle', 0.13);
    this.tone(2580, 1220, 0.22, 'sine', 0.09, 0.016);
    this.noise(0.2, 0.16, 3400);
  }
  // Unit R-29 Glaive SFX
  public glaiveThrow(heavy = false): void {
    this.tone(heavy ? 640 : 840, 220, 0.18, 'triangle', 0.13);
    this.tone(heavy ? 320 : 420, 180, 0.26, 'sine', 0.09, 0.04);
    this.noise(heavy ? 0.32 : 0.24, 0.15, 1150);
  }
  public glaiveApex(): void {
    this.tone(1046.5, 1567.98, 0.15, 'sine', 0.11);
  }
  public glaiveCatch(): void {
    this.tone(460, 185, 0.09, 'triangle', 0.14);
    this.tone(1320, 980, 0.08, 'sine', 0.08, 0.015);
  }
  public glaiveDeflect(): void {
    this.tone(587.33, 880, 0.16, 'triangle', 0.13);
    this.tone(880, 1318.5, 0.18, 'sine', 0.11, 0.014);
    this.tone(1318.5, 1760, 0.2, 'triangle', 0.09, 0.028);
  }
  public glaiveDart(): void {
    this.tone(1280, 280, 0.11, 'sawtooth', 0.085);
  }
  public glaiveCrit(): void {
    this.tone(124, 26, 0.36, 'sine', 0.3);
    this.tone(659.25, 1318.5, 0.24, 'triangle', 0.12, 0.015);
    this.tone(987.77, 1975.5, 0.28, 'sine', 0.09, 0.03);
    this.noise(0.16, 0.18, 3000);
  }
  // Unit D-30 Dredge SFX
  public dredgeSonar(): void {
    this.tone(68, 165, 0.3, 'sawtooth', 0.11);
    this.tone(520, 480, 0.22, 'sine', 0.09, 0.02);
  }
  public dredgeBreach(heavy = false): void {
    this.tone(heavy ? 125 : 95, 34, 0.26, 'sine', heavy ? 0.26 : 0.2);
    this.noise(0.24, 0.18, 1400);
  }
  public dredgeDive(): void {
    this.tone(220, 46, 0.2, 'triangle', 0.19);
  }
  public dredgeMineBlast(isCyan = false): void {
    this.tone(isCyan ? 150 : 112, 28, 0.3, 'sine', 0.24);
    if (isCyan) {
      this.tone(659.25, 987.77, 0.18, 'triangle', 0.11, 0.015);
      this.tone(987.77, 1318.5, 0.22, 'sine', 0.09, 0.03);
    } else {
      this.noise(0.18, 0.16, 950);
    }
  }
  public dredgeCrit(): void {
    this.tone(126, 24, 0.38, 'sine', 0.32);
    this.tone(587.33, 1174.66, 0.24, 'triangle', 0.12, 0.015);
    this.tone(880, 1760, 0.26, 'sine', 0.1, 0.03);
    this.noise(0.16, 0.18, 2900);
  }
  // Unit R-08 The Shooter (Tri-Rail Artillery) SFX
  public shooterLock(): void {
    this.tone(280, 920, 0.36, 'sine', 0.09);
    this.tone(560, 1480, 0.32, 'triangle', 0.045, 0.02);
    this.noise(0.06, 0.035, 3400);
  }
  public shooterShot(railIdx: number): void {
    const pitchMult = railIdx === 0 ? 1.14 : railIdx === 1 ? 1.0 : 0.88;
    this.tone(165 * pitchMult, 36, 0.16, 'sine', 0.2);
    this.tone(840 * pitchMult, 145 * pitchMult, 0.14, 'sawtooth', 0.11);
    this.tone(1420 * pitchMult, 380 * pitchMult, 0.11, 'triangle', 0.07);
    this.noise(0.11, 0.14, 2100 * pitchMult);
  }
  public shooterCool(): void {
    this.noise(0.5, 0.065, 3100);
    this.tone(420, 210, 0.28, 'sine', 0.04);
  }
  public shooterHit(isCrit = false): void {
    const m = isCrit ? 1.25 : 1.0;
    this.tone(155, 36, 0.2, 'sine', 0.22 * m);
    this.tone(1280, 480, 0.16, 'triangle', 0.12 * m);
    this.tone(1960, 1180, 0.18, 'sine', 0.08 * m, 0.02);
    this.noise(0.16, 0.16 * m, 2600);
  }
  // Neural Hack [H] SFX
  public hackConnect(): void {
    this.tone(420, 960, 0.14, 'triangle', 0.14, 0, false);
    this.tone(840, 1480, 0.18, 'sine', 0.12, 0.055, false);
    this.noise(0.08, 0.06, 3200);
  }
  public hackEject(): void {
    this.tone(860, 280, 0.15, 'triangle', 0.13, 0, false);
    this.tone(540, 170, 0.18, 'sine', 0.1, 0.04, false);
  }
  public hackAction(): void {
    this.tone(620, 1180, 0.11, 'triangle', 0.13);
    this.noise(0.07, 0.08, 2500);
  }
  public hackAlert(): void {
    this.tone(960, 640, 0.11, 'sawtooth', 0.13, 0, false);
    this.tone(1140, 560, 0.13, 'sawtooth', 0.12, 0.12, false);
  }

  private softTone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
    attack = 0.004
  ): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(28, f0), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1), now + dur);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(attack, dur * 0.35));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + dur + 0.015);
    } catch {
      // Ignore
    }
  }

  /** Celeste-style dialogue typewriter keystroke + character vocal formant blip */
  public dialogueTypeTick(
    speaker: CutsceneSpeakerId,
    mood: CutsceneMood = 'calm',
    char = 'a',
    charIndex = 0
  ): void {
    if (!this.ctx || !this.sfxBus || this.muted) return;
    const info = computeDialogueCharAudio(char, charIndex, speaker, mood);
    if (info.silent) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTypeTickAt < 0.026) return;
    this.lastTypeTickAt = now;

    const prof = getCutsceneVoiceProfile(speaker, mood);
    // Crisp tactile typewriter key-click
    this.noise(0.017, prof.keyClickVol * prof.volMult, prof.keyClickHz * (0.94 + (charIndex % 5) * 0.03));

    if (info.isSoftPunct) {
      this.softTone(info.freqHz, info.freqHz * 0.85, 0.024, 'triangle', 0.045 * prof.volMult, 0, 0.002);
      return;
    }

    const baseVol = (speaker === 'sentinel' ? 0.088 : 0.105) * prof.volMult;
    this.softTone(info.freqHz, info.freqHz * prof.glide, prof.durSec, prof.wave, baseVol, 0, 0.004);
    this.softTone(
      info.freqHz * prof.overtoneMult,
      info.freqHz * prof.overtoneMult * prof.glide,
      prof.durSec * 0.85,
      prof.overtoneWave,
      prof.overtoneVol * prof.volMult,
      0.004,
      0.004
    );

    if (prof.glitchNoise > 0 && charIndex % 3 === 0) {
      this.noise(0.024, prof.glitchNoise, mood === 'corrupted' ? 3100 : 2400);
    }
  }

  public cutsceneLineComplete(): void {
    this.softTone(660, 990, 0.06, 'sine', 0.07, 0, 0.003);
  }

  public cutsceneAdvance(mood: CutsceneMood = 'calm'): void {
    const f = mood === 'alert' ? 587.33 : mood === 'corrupted' ? 415.3 : 523.25;
    this.softTone(f, f * 1.25, 0.075, 'triangle', 0.1, 0, 0.004);
    this.softTone(f * 1.5, f * 1.52, 0.09, 'sine', 0.075, 0.032, 0.004);
    this.noise(0.022, 0.04, 3400);
  }

  public cutsceneStart(): void {
    this.softTone(196, 293.66, 0.24, 'sine', 0.1, 0, 0.025);
    this.softTone(392, 587.33, 0.28, 'triangle', 0.08, 0.06, 0.02);
  }

  public cutsceneEnd(skipped = false): void {
    if (skipped) {
      this.softTone(620, 310, 0.11, 'triangle', 0.09, 0, 0.004);
      this.noise(0.04, 0.045, 2200);
    } else {
      this.softTone(523.25, 783.99, 0.16, 'sine', 0.09, 0, 0.008);
      this.softTone(783.99, 1046.5, 0.22, 'triangle', 0.08, 0.065, 0.01);
    }
  }

  public cutsceneTitleCard(): void {
    this.softTone(92, 42, 0.42, 'sine', 0.19, 0, 0.012);
    this.softTone(261.63, 261.63, 0.44, 'triangle', 0.085, 0.03, 0.04);
    this.softTone(392.0, 392.0, 0.46, 'sine', 0.075, 0.06, 0.04);
    this.softTone(587.33, 587.33, 0.5, 'sine', 0.06, 0.1, 0.04);
  }

  public cutsceneCameraMove(zoom = 1): void {
    const f0 = zoom >= 1.1 ? 190 : 320;
    const f1 = zoom >= 1.1 ? 340 : 170;
    this.softTone(f0, f1, 0.28, 'sine', 0.055, 0, 0.03);
    this.noise(0.18, 0.032, zoom >= 1.1 ? 920 : 640);
  }

  public cutsceneFx(effect: 'shake' | 'shockwave' | 'flash' | 'slowmo'): void {
    if (effect === 'slowmo') {
      this.slowTime();
      return;
    }
    if (effect === 'shake') {
      this.softTone(98, 32, 0.34, 'sawtooth', 0.15, 0, 0.008);
      this.noise(0.3, 0.13, 380);
      return;
    }
    if (effect === 'shockwave') {
      this.softTone(240, 52, 0.28, 'triangle', 0.18, 0, 0.006);
      this.softTone(720, 1480, 0.22, 'sine', 0.09, 0.02, 0.01);
      this.noise(0.2, 0.11, 1800);
      return;
    }
    // 'flash'
    this.softTone(980, 1960, 0.18, 'sine', 0.11, 0, 0.005);
    this.noise(0.14, 0.09, 3600);
  }

  public cutsceneActorCue(action: 'walk' | 'run' | 'dash' | 'flip_gravity' | 'pose' = 'walk'): void {
    if (action === 'dash') {
      this.dash();
      return;
    }
    if (action === 'flip_gravity') {
      this.flip(true);
      return;
    }
    if (action === 'pose') {
      this.softTone(440, 880, 0.16, 'triangle', 0.085, 0, 0.008);
      this.softTone(880, 1320, 0.18, 'sine', 0.065, 0.05, 0.01);
      return;
    }
    const count = action === 'run' ? 4 : 3;
    const gap = action === 'run' ? 0.12 : 0.18;
    for (let i = 0; i < count; i++) {
      this.softTone(145, 58, 0.05, 'triangle', 0.075, i * gap, 0.002);
    }
  }

  public crystalRefill(): void {
    this.softTone(660, 1320, 0.14, 'triangle', 0.11, 0, 0.004);
    this.softTone(990, 1760, 0.18, 'sine', 0.09, 0.035, 0.004);
  }

  public dreamPhase(exit = false): void {
    if (exit) {
      this.softTone(320, 960, 0.18, 'sine', 0.12, 0, 0.005);
      this.softTone(640, 1420, 0.16, 'triangle', 0.08, 0.03, 0.004);
    } else {
      this.softTone(520, 210, 0.16, 'sine', 0.1, 0, 0.006);
      this.noise(0.11, 0.05, 1600);
    }
  }

  public wallJump(): void {
    this.softTone(240, 520, 0.09, 'triangle', 0.1, 0, 0.003);
    this.noise(0.05, 0.055, 1900);
  }

  public wavedash(): void {
    this.softTone(290, 880, 0.16, 'sawtooth', 0.09, 0, 0.004);
    this.softTone(580, 1340, 0.18, 'triangle', 0.09, 0.025, 0.004);
  }

  public pogoClang(): void {
    this.softTone(940, 1680, 0.08, 'triangle', 0.12, 0, 0.002);
    this.softTone(470, 820, 0.11, 'sine', 0.09, 0.015, 0.002);
    this.noise(0.04, 0.06, 3600);
  }

  public slamImpact(): void {
    this.softTone(165, 42, 0.24, 'sawtooth', 0.18, 0, 0.004);
    this.softTone(310, 75, 0.18, 'triangle', 0.12, 0.01, 0.003);
    this.noise(0.16, 0.12, 720);
  }

  public zipLaunch(): void {
    this.softTone(220, 740, 0.18, 'sawtooth', 0.095, 0, 0.005);
    this.noise(0.12, 0.055, 2400);
  }

  public grappleSnap(): void {
    this.softTone(420, 1140, 0.14, 'triangle', 0.11, 0, 0.003);
    this.softTone(840, 1520, 0.11, 'sine', 0.08, 0.03, 0.003);
  }

  public turboBumper(): void {
    this.softTone(360, 1280, 0.17, 'triangle', 0.13, 0, 0.003);
    this.softTone(720, 1920, 0.16, 'sine', 0.09, 0.02, 0.003);
  }

  public beatTick(isA: boolean): void {
    const f = isA ? 540 : 410;
    this.softTone(f, f * 0.94, 0.045, 'sine', 0.045, 0, 0.002);
  }

  public glassShatter(): void {
    this.softTone(1380, 720, 0.11, 'triangle', 0.085, 0, 0.002);
    this.noise(0.09, 0.075, 4600);
  }

  public teslaEnter(): void {
    this.softTone(320, 1480, 0.14, 'sawtooth', 0.11, 0, 0.003);
    this.softTone(640, 2100, 0.12, 'triangle', 0.09, 0.02, 0.002);
    this.noise(0.08, 0.07, 4200);
  }

  public teslaExit(): void {
    this.softTone(920, 1860, 0.16, 'triangle', 0.12, 0, 0.003);
    this.softTone(460, 1180, 0.18, 'sine', 0.095, 0.025, 0.003);
    this.noise(0.11, 0.075, 3400);
  }

  public cryoPistonExtend(): void {
    this.softTone(180, 620, 0.15, 'triangle', 0.11, 0, 0.004);
    this.softTone(1240, 1980, 0.12, 'sine', 0.075, 0.02, 0.003);
    this.noise(0.09, 0.06, 3800);
  }

  public laserGrindTick(): void {
    this.softTone(1460, 1780, 0.04, 'sine', 0.042, 0, 0.002);
    this.noise(0.032, 0.03, 5200);
  }

  public kineticRecord(): void {
    this.softTone(380, 760, 0.11, 'sine', 0.1, 0, 0.003);
    this.softTone(570, 1140, 0.13, 'triangle', 0.085, 0.03, 0.003);
  }

  public kineticReplay(): void {
    this.softTone(440, 1320, 0.17, 'sawtooth', 0.105, 0, 0.003);
    this.softTone(880, 1760, 0.18, 'triangle', 0.1, 0.02, 0.003);
  }

  public chronoAnchorPlace(): void {
    this.softTone(520, 390, 0.16, 'sine', 0.11, 0, 0.005);
    this.softTone(780, 585, 0.18, 'triangle', 0.08, 0.03, 0.005);
  }

  public chronoAnchorSnap(): void {
    this.softTone(260, 1240, 0.18, 'sine', 0.13, 0, 0.003);
    this.softTone(1240, 620, 0.16, 'triangle', 0.1, 0.04, 0.003);
    this.noise(0.09, 0.06, 2800);
  }
}

export const audioEngine = new GravityAudioEngine();
