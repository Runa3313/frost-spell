export type SpellId = 'crystal' | 'snowman' | 'blizzard' | 'frost';

export const SPELL_IDS: SpellId[] = ['crystal', 'snowman', 'blizzard', 'frost'];

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Raw MediaPipe hand data (normalized video coordinates, un-mirrored). */
export interface RawHand {
  /** 'Left' | 'Right' as reported by MediaPipe (subject's perspective). */
  label: string;
  score: number;
  landmarks: Vec3[];
}

export interface RawHandFrame {
  hands: RawHand[];
  /** performance.now() when the frame was processed. */
  time: number;
  /** Increments for each new detection result. */
  frameId: number;
  /** Mouth centre from face detection (normalized video coords, un-mirrored). */
  mouth: { x: number; y: number } | null;
  /** performance.now() of the last face detection that found a mouth. */
  mouthTime: number;
  /** 0..1 how much the mouth looks like it is blowing ("haa" open jaw / "fuu" pursed lips). */
  mouthBlow: number;
}

/** Live breath reading the engine polls every frame. */
export interface BreathReading {
  /** 0..1 breath-likeness (already smoothed). */
  score: number;
  /** Loudness relative to the threshold (1 = threshold). */
  level: number;
}

export type CameraStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unsupported' | 'error';
export type MicStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unsupported' | 'error';
export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error' | 'off';

/** Live status the engine reports to the UI a few times per second. */
export interface EngineStatus {
  fps: number;
  quality: number;
  handsVisible: number;
  pointing: boolean;
  /** 0..1 progress of the "circle with both hands" gesture. */
  circleProgress: number;
  /** 0..1 charge of the blizzard orb. */
  blizzardCharge: number;
  /** 0..1 share of the screen covered by breath frost. */
  frostCoverage: number;
}

export interface SpellEvent {
  spell: SpellId;
  /** 'gesture' | 'breath' | 'manual' | 'pointer' */
  source: string;
}
