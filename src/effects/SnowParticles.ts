/**
 * Reusable snow / sparkle emitters built on the shared ParticleSystem.
 */
import { MODE_ATTRACT, MODE_FREE, MODE_ORBIT, ParticleSystem, SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE } from './ParticleSystem';
import { frostColor, PALETTE, rand } from '../utils/math';

/** Gentle ambient snowfall across the whole screen. */
export class Snowfall {
  private acc = 0;
  /** Extra intensity that decays over time (e.g. after a blizzard). */
  boost = 0;

  constructor(private ps: ParticleSystem) {}

  update(dt: number, W: number, H: number, baseRate: number) {
    this.boost = Math.max(0, this.boost - dt * 0.12);
    const rate = (baseRate + this.boost * 180) * this.ps.quality * (W / 1280);
    this.acc += rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      if (this.ps.available < 400) break;
      const far = Math.random() < 0.6;
      this.ps.spawn({
        x: rand(-W / 2 - 40, W / 2 + 40),
        y: H / 2 + rand(5, 40),
        vx: rand(-15, 15),
        vy: far ? rand(-35, -60) : rand(-70, -120),
        life: H / 40 + 4,
        size: far ? rand(2.5, 5) : rand(5, 11),
        color: Math.random() < 0.85 ? PALETTE.frost : PALETTE.ice,
        alpha: far ? rand(0.25, 0.45) : rand(0.5, 0.85),
        shape: !far && Math.random() < 0.35 ? SHAPE_FLAKE : SHAPE_DOT,
        drag: 0.05,
        wobble: rand(10, 30),
        fadeIn: 0.6,
      });
    }
  }
}

/** Ring of particles that converges into a point (used to "gather" ice). */
export function gatherRing(ps: ParticleSystem, x: number, y: number, count: number, rMin: number, rMax: number, opts?: { spin?: number; life?: number; k?: number }) {
  const ids: number[] = [];
  const n = Math.round(count * ps.quality);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(rMin, rMax);
    const id = ps.spawn({
      x: x + Math.cos(a) * r,
      y: y + Math.sin(a) * r,
      vx: -Math.sin(a) * r * 1.5,
      vy: Math.cos(a) * r * 1.5,
      life: opts?.life ?? rand(0.5, 0.8),
      size: rand(3, 8),
      color: frostColor(),
      alpha: rand(0.6, 1),
      shape: Math.random() < 0.3 ? SHAPE_SPARKLE : SHAPE_DOT,
      mode: MODE_ATTRACT,
      tx: x,
      ty: y,
      k: opts?.k ?? rand(30, 60),
      spin: opts?.spin ?? 0,
      fadeIn: 0.12,
    });
    if (id >= 0) ids.push(id);
  }
  return ids;
}

/** Radial burst of sparkles. */
export function sparkleBurst(ps: ParticleSystem, x: number, y: number, count: number, speed: number, opts?: { size?: [number, number]; life?: [number, number]; gravity?: number }) {
  const n = Math.round(count * ps.quality);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * rand(0.3, 1);
    const sz = opts?.size ?? [4, 12];
    const lf = opts?.life ?? [0.5, 1.2];
    ps.spawn({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      life: rand(lf[0], lf[1]),
      size: rand(sz[0], sz[1]),
      color: frostColor(),
      shape: Math.random() < 0.55 ? SHAPE_SPARKLE : Math.random() < 0.5 ? SHAPE_FLAKE : SHAPE_DOT,
      drag: 2.4,
      gravity: opts?.gravity ?? 20,
      twinkle: 0.6,
    });
  }
}

/** A single drifting sparkle (trails). */
export function sparkle(ps: ParticleSystem, x: number, y: number, vx = 0, vy = -20, size = 6, life = 0.9) {
  return ps.spawn({
    x, y, vx, vy,
    life: rand(life * 0.6, life * 1.2),
    size: rand(size * 0.5, size * 1.2),
    color: frostColor(),
    shape: Math.random() < 0.5 ? SHAPE_SPARKLE : SHAPE_DOT,
    drag: 1.5,
    gravity: 25,
    wobble: 30,
    twinkle: 0.8,
  });
}

/** A swirling vortex of particles around a point. */
export function vortex(ps: ParticleSystem, x: number, y: number, count: number, rMin: number, rMax: number, spin: number, shrink: number, life: number) {
  const ids: number[] = [];
  const n = Math.round(count * ps.quality);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(rMin, rMax);
    const id = ps.spawn({
      x: x + Math.cos(a) * r,
      y: y + Math.sin(a) * r * 0.8,
      life: rand(life * 0.7, life),
      size: rand(3, 9),
      color: frostColor(),
      shape: Math.random() < 0.25 ? SHAPE_FLAKE : SHAPE_DOT,
      mode: MODE_ORBIT,
      tx: x,
      ty: y,
      spin: spin * rand(0.7, 1.3),
      k: shrink,
      fadeIn: 0.2,
      twinkle: 0.3,
    });
    if (id >= 0) ids.push(id);
  }
  return ids;
}

export { MODE_ATTRACT, MODE_FREE, MODE_ORBIT, SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE };
