import type { Vec2 } from '../types';

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randSign = () => (Math.random() < 0.5 ? -1 : 1);
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** Frame-rate independent exponential approach: returns the lerp factor. */
export const damp = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutBack = (t: number, s = 1.70158) => {
  t = clamp(t) - 1;
  return t * t * ((s + 1) * t + s) + 1;
};
export const easeOutElastic = (t: number) => {
  t = clamp(t);
  if (t === 0 || t === 1) return t;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
};

/** Wrap an angle to (-PI, PI]. */
export const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
};

/** Small deterministic PRNG so crystals can be generated from a seed. */
export function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converts '#RRGGBB' to [r,g,b] 0..1 (sRGB, no colour management). */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const PALETTE = {
  ice: hexToRgb('#BDEBFF'),
  frost: hexToRgb('#F7FCFF'),
  crystal: hexToRgb('#82CFFF'),
  lavender: hexToRgb('#C9B8FF'),
  navy: hexToRgb('#111C3B'),
  silver: hexToRgb('#DCE8F5'),
};

export type RGB = [number, number, number];

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Pick a random colour from the frost palette, weighted towards white/ice. */
export function frostColor(): RGB {
  const r = Math.random();
  if (r < 0.38) return PALETTE.frost;
  if (r < 0.68) return PALETTE.ice;
  if (r < 0.86) return PALETTE.crystal;
  if (r < 0.95) return PALETTE.silver;
  return PALETTE.lavender;
}
