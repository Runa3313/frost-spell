/**
 * A single pooled GPU point system that every spell shares.
 *
 * - Fixed capacity, struct-of-arrays storage (typed arrays), O(1) allocation via
 *   a free-list. Nothing is allocated inside the animation loop.
 * - Three behaviours per particle:
 *     FREE    – velocity + drag + gravity + gentle wobble (snowfall, bursts)
 *     ATTRACT – damped spring towards a target (gathering into shapes)
 *     ORBIT   – spirals around a target (swirling vortices)
 * - Spells can keep particle indices and move their targets every frame; a
 *   generation counter guards against touching a recycled slot.
 */
import * as THREE from 'three';
import { createParticleMaterial } from './FrostShader';
import type { RGB } from '../utils/math';

export const MODE_FREE = 0;
export const MODE_ATTRACT = 1;
export const MODE_ORBIT = 2;

export const SHAPE_DOT = 0;
export const SHAPE_SPARKLE = 1;
export const SHAPE_FLAKE = 2;
/** Thin wind streak aligned with the particle's velocity. */
export const SHAPE_STREAK = 3;

export interface SpawnOptions {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  life: number;
  size: number;
  color: RGB;
  alpha?: number;
  shape?: number;
  drag?: number;
  gravity?: number;
  wobble?: number;
  mode?: number;
  tx?: number;
  ty?: number;
  /** ATTRACT: spring stiffness. ORBIT: radial shrink rate per second. */
  k?: number;
  /** Angular speed (rad/s) for ORBIT, tangential swirl for ATTRACT. */
  spin?: number;
  /** Seconds to fade in. */
  fadeIn?: number;
  /** Twinkle amount 0..1. */
  twinkle?: number;
  /** Size growth rate per second (size *= e^(grow·dt)); makes breath puffs swell towards the viewer. */
  grow?: number;
}

export interface ParticleHandle {
  index: number;
  gen: number;
}

export class ParticleSystem {
  readonly capacity: number;
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;

  // Simulation state
  px: Float32Array; py: Float32Array; vx: Float32Array; vy: Float32Array;
  life: Float32Array; maxLife: Float32Array; size: Float32Array;
  cr: Float32Array; cg: Float32Array; cb: Float32Array; alpha: Float32Array;
  shape: Float32Array; drag: Float32Array; grav: Float32Array; wob: Float32Array;
  mode: Uint8Array; tx: Float32Array; ty: Float32Array; k: Float32Array; spin: Float32Array;
  fadeIn: Float32Array; twinkle: Float32Array; seed: Float32Array; grow: Float32Array;
  alive: Uint8Array; gen: Uint32Array;

  private free: Int32Array;
  private freeTop: number;
  private highWater = 0;
  activeCount = 0;

  // GPU buffers
  private aPos: THREE.BufferAttribute;
  private aColor: THREE.BufferAttribute;
  private aSize: THREE.BufferAttribute;
  private aShape: THREE.BufferAttribute;
  private aSeed: THREE.BufferAttribute;

  /** Global multiplier on spawn counts set by the adaptive quality system. */
  quality = 1;

  constructor(capacity = 9000) {
    this.capacity = capacity;
    const f = () => new Float32Array(capacity);
    this.px = f(); this.py = f(); this.vx = f(); this.vy = f();
    this.life = f(); this.maxLife = f(); this.size = f();
    this.cr = f(); this.cg = f(); this.cb = f(); this.alpha = f();
    this.shape = f(); this.drag = f(); this.grav = f(); this.wob = f();
    this.mode = new Uint8Array(capacity); this.tx = f(); this.ty = f(); this.k = f(); this.spin = f();
    this.fadeIn = f(); this.twinkle = f(); this.seed = f(); this.grow = f();
    this.alive = new Uint8Array(capacity);
    this.gen = new Uint32Array(capacity);
    this.free = new Int32Array(capacity);
    for (let i = 0; i < capacity; i++) this.free[i] = capacity - 1 - i;
    this.freeTop = capacity;

    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.aShape = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    this.aSeed = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aShape', this.aShape);
    geo.setAttribute('aSeed', this.aSeed);
    geo.setDrawRange(0, 0);
    this.material = createParticleMaterial();
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  /** Spawn one particle. Returns its index or -1 when the pool is full. */
  spawn(o: SpawnOptions): number {
    if (this.freeTop === 0) return -1;
    const i = this.free[--this.freeTop];
    this.alive[i] = 1;
    this.gen[i]++;
    this.activeCount++;
    if (i + 1 > this.highWater) this.highWater = i + 1;
    this.px[i] = o.x; this.py[i] = o.y;
    this.vx[i] = o.vx ?? 0; this.vy[i] = o.vy ?? 0;
    this.life[i] = o.life; this.maxLife[i] = o.life;
    this.size[i] = o.size;
    this.cr[i] = o.color[0]; this.cg[i] = o.color[1]; this.cb[i] = o.color[2];
    this.alpha[i] = o.alpha ?? 1;
    this.shape[i] = o.shape ?? SHAPE_DOT;
    this.drag[i] = o.drag ?? 0.6;
    this.grav[i] = o.gravity ?? 0;
    this.wob[i] = o.wobble ?? 0;
    this.mode[i] = o.mode ?? MODE_FREE;
    this.tx[i] = o.tx ?? o.x; this.ty[i] = o.ty ?? o.y;
    this.k[i] = o.k ?? 18;
    this.spin[i] = o.spin ?? 0;
    this.fadeIn[i] = o.fadeIn ?? 0.08;
    this.twinkle[i] = o.twinkle ?? 0;
    this.grow[i] = o.grow ?? 0;
    this.seed[i] = Math.random();
    return i;
  }

  handle(i: number): ParticleHandle | null {
    return i < 0 ? null : { index: i, gen: this.gen[i] };
  }

  /** True when the handle still points at the same living particle. */
  valid(h: ParticleHandle) {
    return this.alive[h.index] === 1 && this.gen[h.index] === h.gen;
  }

  kill(i: number) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    this.free[this.freeTop++] = i;
    this.activeCount--;
  }

  /** Switch a particle to free flight with a new velocity, optionally shortening its life. */
  release(i: number, vx: number, vy: number, life?: number) {
    this.mode[i] = MODE_FREE;
    this.vx[i] = vx;
    this.vy[i] = vy;
    if (life !== undefined) {
      this.life[i] = life;
      this.maxLife[i] = Math.max(life, 0.01);
    }
  }

  /** Radial push + swirl for all particles within `radius` (used by breath wind). Free particles only. */
  impulse(x: number, y: number, radius: number, strength: number, swirl: number) {
    for (let i = 0; i < this.highWater; i++) {
      if (!this.alive[i] || this.mode[i] !== MODE_FREE) continue;
      const dx = this.px[i] - x;
      const dy = this.py[i] - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 1e-3) continue;
      const f = (1 - d / radius) * strength;
      this.vx[i] += (dx / d) * f - (dy / d) * f * swirl;
      this.vy[i] += (dy / d) * f + (dx / d) * f * swirl;
    }
  }

  clear() {
    for (let i = 0; i < this.highWater; i++) if (this.alive[i]) this.kill(i);
    this.highWater = 0;
  }

  /** Remaining free slots, so emitters can scale down when the pool is busy. */
  get available() {
    return this.freeTop;
  }

  update(dt: number, time: number, windX = 0) {
    const pos = this.aPos.array as Float32Array;
    const col = this.aColor.array as Float32Array;
    const siz = this.aSize.array as Float32Array;
    const shp = this.aShape.array as Float32Array;
    const sed = this.aSeed.array as Float32Array;
    let hw = 0;
    for (let i = 0; i < this.highWater; i++) {
      if (!this.alive[i]) {
        siz[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.kill(i);
        siz[i] = 0;
        continue;
      }
      hw = i + 1;
      const m = this.mode[i];
      if (m === MODE_FREE) {
        const w = this.wob[i];
        if (w > 0) {
          const s = this.seed[i] * 100;
          this.vx[i] += Math.sin(time * 1.3 + s) * w * dt + windX * dt;
          this.vy[i] += Math.cos(time * 0.9 + s * 1.7) * w * 0.4 * dt;
        }
        this.vy[i] -= this.grav[i] * dt;
        const dr = Math.exp(-this.drag[i] * dt);
        this.vx[i] *= dr;
        this.vy[i] *= dr;
      } else if (m === MODE_ATTRACT) {
        // Critically-damped spring towards (tx, ty) + optional tangential swirl.
        const k = this.k[i];
        const dx = this.tx[i] - this.px[i];
        const dy = this.ty[i] - this.py[i];
        const c = 2 * Math.sqrt(k) * 0.85;
        this.vx[i] += (dx * k - this.vx[i] * c - dy * this.spin[i]) * dt;
        this.vy[i] += (dy * k - this.vy[i] * c + dx * this.spin[i]) * dt;
      } else {
        // ORBIT: rotate around the target and spiral inward.
        const dx = this.px[i] - this.tx[i];
        const dy = this.py[i] - this.ty[i];
        const a = this.spin[i] * dt;
        const cs = Math.cos(a);
        const sn = Math.sin(a);
        const shrink = Math.max(0, 1 - this.k[i] * dt);
        const nx = (dx * cs - dy * sn) * shrink;
        const ny = (dx * sn + dy * cs) * shrink;
        this.vx[i] = (this.tx[i] + nx - this.px[i]) / dt;
        this.vy[i] = (this.ty[i] + ny - this.py[i]) / dt;
      }
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      if (this.grow[i] !== 0) this.size[i] = Math.min(260, this.size[i] * Math.exp(this.grow[i] * dt));

      // Alpha envelope: fade in, hold, fade out over the last 35% of life.
      const age = this.maxLife[i] - this.life[i];
      const fin = this.fadeIn[i] > 0 ? Math.min(1, age / this.fadeIn[i]) : 1;
      const fout = Math.min(1, this.life[i] / (this.maxLife[i] * 0.35));
      let a = this.alpha[i] * fin * fout;
      const tw = this.twinkle[i];
      if (tw > 0) a *= 1 - tw * 0.5 + tw * 0.5 * Math.sin(time * (6 + this.seed[i] * 8) + this.seed[i] * 50);

      pos[i * 3] = this.px[i];
      pos[i * 3 + 1] = this.py[i];
      pos[i * 3 + 2] = 0;
      col[i * 4] = this.cr[i];
      col[i * 4 + 1] = this.cg[i];
      col[i * 4 + 2] = this.cb[i];
      col[i * 4 + 3] = a;
      siz[i] = this.size[i];
      shp[i] = this.shape[i];
      // Streaks carry their direction (velocity angle) in the seed channel.
      sed[i] = this.shape[i] === SHAPE_STREAK ? Math.atan2(this.vy[i], this.vx[i]) : this.seed[i];
    }
    this.highWater = hw;
    // Free-list order means highWater may shrink; keep slots below it compacted by reuse order.
    const geo = this.points.geometry;
    geo.setDrawRange(0, hw);
    this.aPos.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aShape.needsUpdate = true;
    this.aSeed.needsUpdate = true;
    this.material.uniforms.uTime.value = time;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
