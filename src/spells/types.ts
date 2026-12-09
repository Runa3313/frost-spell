import type * as THREE from 'three';
import type { ParticleSystem } from '../effects/ParticleSystem';
import type { SpellId, Vec2 } from '../types';
import type { GestureFrame } from '../utils/gestureDetection';

export interface PointerInfo {
  /** World coordinates (px, origin centre, y up). */
  x: number;
  y: number;
  down: boolean;
  /** Seconds since the pointer last moved (hover detection). */
  idle: number;
  speed: number;
  /** Whether the pointer is over the canvas at all. */
  inside: boolean;
  /** The current press is used by another effect (e.g. wiping frost), not crystals. */
  consumed: boolean;
}

export interface SpellContext {
  scene: THREE.Scene;
  ps: ParticleSystem;
  W: number;
  H: number;
  time: number;
  selected: SpellId | null;
  gestures: GestureFrame;
  pointer: PointerInfo;
  /** Camera shake request (px). */
  shake: (amount: number) => void;
  /** Frost edge intensity request (0..1). */
  frost: (amount: number) => void;
  snowBoost: (amount: number) => void;
  /** Mouth position (world px). Tracked by face detection, or a default spot. */
  mouth: Vec2;
  mouthTracked: boolean;
  /** Current breath gust strength 0..~1.3 (0 = not blowing). */
  gust: number;
}

/** Point between the hands (or a fallback) where summoning effects originate. */
export function handsCenter(ctx: SpellContext, fallback: Vec2): Vec2 {
  const p = ctx.gestures.palms;
  if (p.length >= 2) return { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
  if (p.length === 1) return { x: p[0].x, y: p[0].y };
  return fallback;
}
