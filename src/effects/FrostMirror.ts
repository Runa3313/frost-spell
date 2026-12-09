/**
 * FROST MIRROR — breath fogs the screen like cold glass, then it melts.
 *
 * A "frost density" grid (320×180) covers the screen. It is
 * uploaded every frame as a texture; the background shader uses it to blur and
 * whiten the camera image and draw feathery ice crystals where it is dense
 * (see createBackgroundMaterial). Effects drawn on top stay crisp, so it really
 * looks like magic in front of a frozen window.
 *
 *  - Breathing: frost grows outward from the mouth. The longer you blow, the
 *    wider it spreads; noise makes the edge irregular like real condensation.
 *  - After you stop: a short pause, then it melts. Each cell melts at its own
 *    rate (noise), so the frost thins at the edges and breaks into patches,
 *    and water drops run down leaving clear streaks behind them.
 *  - Wiping: a fingertip or the mouse clears the frost along its path, like
 *    drawing on a fogged window; drops form under the stroke and run down.
 */
import * as THREE from 'three';
import { SHAPE_DOT } from './ParticleSystem';
import { clamp, PALETTE, rand } from '../utils/math';
import type { SpellContext } from '../spells/types';

const GW = 320;
const GH = 180;
const MAX_DENSITY = 0.92;
/** Seconds the frost stays after the last breath / stroke before it starts to melt. */
const MELT_DELAY = 2.5;

interface Drip {
  x: number;
  y: number;
  vy: number;
  age: number;
  dry: number;
  wob: number;
}

/** Small value-noise helper (CPU side) for irregular edges and melt rates. */
function makeNoise(seed: number) {
  const hash = (x: number, y: number) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;
}

export class FrostMirror {
  readonly texture: THREE.DataTexture;
  private dens = new Float32Array(GW * GH);
  private data = new Uint8Array(GW * GH);
  private edgeNoise = new Float32Array(GW * GH);
  private meltNoise = new Float32Array(GW * GH);
  private drips: Drip[] = [];
  private breathTime = 0;
  private sinceBreath = 99;
  private dripAcc = 0;
  private dirty = true;
  coverage = 0;
  /** True while frost is building from breath (used for the cast toast). */
  forming = false;

  constructor() {
    this.texture = new THREE.DataTexture(this.data, GW, GH, THREE.RedFormat, THREE.UnsignedByteType);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    this.reseed();
  }

  private reseed() {
    const n1 = makeNoise(Math.random() * 100);
    const n2 = makeNoise(Math.random() * 100);
    for (let y = 0; y < GH; y++)
      for (let x = 0; x < GW; x++) {
        this.edgeNoise[y * GW + x] = n1(x / 18, y / 18);
        this.meltNoise[y * GW + x] = n2(x / 12, y / 12);
      }
  }

  /** Cell index for a world point (origin at screen centre, y up). */
  private cellAt(wx: number, wy: number, W: number, H: number) {
    const gx = Math.floor((wx / W + 0.5) * GW);
    const gy = Math.floor((wy / H + 0.5) * GH);
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return -1;
    return gy * GW + gx;
  }

  update(dt: number, ctx: SpellContext, gust: number) {
    const { W, H } = ctx;
    const d = this.dens;
    const minDim = Math.min(W, H);

    // ---------- Freezing: grow from the mouth while blowing ----------
    if (gust > 0.08) {
      this.breathTime = Math.min(3, this.breathTime + dt * gust);
      this.sinceBreath = 0;
      this.forming = true;
      const m = ctx.mouth;
      // Radius widens the longer you blow (≈ fills most of the screen after ~2.5 s).
      const R = minDim * (0.2 + 0.75 * clamp(this.breathTime / 2.5));
      const cw = W / GW;
      const ch = H / GH;
      const x0 = Math.max(0, Math.floor((m.x - R * 1.3) / cw + GW / 2));
      const x1 = Math.min(GW - 1, Math.ceil((m.x + R * 1.3) / cw + GW / 2));
      const y0 = Math.max(0, Math.floor((m.y - R * 1.3) / ch + GH / 2));
      const y1 = Math.min(GH - 1, Math.ceil((m.y + R * 1.3) / ch + GH / 2));
      const rate = 1.7 * gust * dt;
      for (let gy = y0; gy <= y1; gy++) {
        const wy = (gy + 0.5 - GH / 2) * ch;
        for (let gx = x0; gx <= x1; gx++) {
          const i = gy * GW + gx;
          const wx = (gx + 0.5 - GW / 2) * cw;
          // Irregular, cloud-like edge: distance is warped by noise.
          const dd = Math.hypot(wx - m.x, (wy - m.y) * 1.1) / R + (this.edgeNoise[i] - 0.5) * 0.55;
          if (dd >= 1) continue;
          const add = rate * Math.pow(1 - dd, 0.6);
          d[i] = Math.min(MAX_DENSITY, d[i] + add);
        }
      }
      this.dirty = true;
    } else {
      this.sinceBreath += dt;
      this.breathTime = Math.max(0, this.breathTime - dt * 0.8);
      this.forming = false;
    }

    // ---------- Melting ----------
    if (this.sinceBreath > MELT_DELAY && this.coverage > 0) {
      // Melting speeds up a little over time; each cell has its own rate → patchy thaw.
      const t = this.sinceBreath - MELT_DELAY;
      const speed = (0.04 + Math.min(t, 8) * 0.015) * dt;
      for (let i = 0; i < d.length; i++) {
        if (d[i] <= 0) continue;
        d[i] = Math.max(0, d[i] - speed * (0.45 + this.meltNoise[i] * 1.3));
      }
      this.dirty = true;

      // Water drops: start in dense frost and run down, wiping a clear trail.
      this.dripAcc += dt * (0.8 + this.coverage * 4);
      while (this.dripAcc > 1 && this.drips.length < 14) {
        this.dripAcc -= 1;
        for (let k = 0; k < 12; k++) {
          const x = rand(-W / 2, W / 2);
          const y = rand(-H * 0.2, H / 2);
          const i = this.cellAt(x, y, W, H);
          if (i >= 0 && d[i] > 0.4) {
            this.drips.push({ x, y, vy: rand(25, 55), age: 0, dry: 0, wob: Math.random() * 10 });
            break;
          }
        }
      }
    }

    // ---------- Drips ----------
    const cw = W / GW;
    for (let k = this.drips.length - 1; k >= 0; k--) {
      const dr = this.drips[k];
      dr.age += dt;
      dr.vy = Math.min(160, dr.vy + dt * 60);
      // Drops move in little jerks, like real condensation.
      const jerk = 0.4 + 0.6 * Math.max(0, Math.sin(ctx.time * 7 + dr.wob));
      dr.y -= dr.vy * dt * jerk;
      dr.x += Math.sin(ctx.time * 2 + dr.wob) * 6 * dt;
      const i = this.cellAt(dr.x, dr.y, W, H);
      if (i >= 0) {
        if (d[i] < 0.08) dr.dry += dt;
        // Clear a narrow trail (the drop "wipes" the frost).
        const gx = i % GW;
        for (let o = -2; o <= 2; o++) {
          const j = i + o;
          if (gx + o < 0 || gx + o >= GW) continue;
          const w = [0.75, 0.4, 0.2, 0.4, 0.75][o + 2];
          d[j] *= w;
          if (j + GW < d.length) d[j + GW] *= 0.5 + w * 0.5;
        }
        this.dirty = true;
      }
      if (i < 0 || dr.dry > 0.25 || dr.age > 4) {
        this.drips.splice(k, 1);
        continue;
      }
      // Bright droplet head.
      ctx.ps.spawn({
        x: dr.x, y: dr.y, life: 0.09, size: Math.max(6, cw * 1.8), color: PALETTE.frost, alpha: 0.8,
        shape: SHAPE_DOT, drag: 0,
      });
    }

    // ---------- Upload ----------
    if (this.dirty) {
      let sum = 0;
      for (let i = 0; i < d.length; i++) {
        this.data[i] = (d[i] * 255) | 0;
        sum += d[i];
      }
      this.coverage = sum / (d.length * MAX_DENSITY);
      this.texture.needsUpdate = true;
      this.dirty = false;
    }
  }

  /** Frost density (0..1) at a world point. */
  densityAt(wx: number, wy: number, W: number, H: number) {
    const i = this.cellAt(wx, wy, W, H);
    return i < 0 ? 0 : this.dens[i] / MAX_DENSITY;
  }

  /**
   * Wipe the frost along a segment (finger / mouse stroke). Soft-edged brush,
   * stamped every half radius so fast strokes stay continuous.
   */
  wipe(x0: number, y0: number, x1: number, y1: number, radius: number, W: number, H: number) {
    const d = this.dens;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / (radius * 0.5)));
    const cw = W / GW;
    const ch = H / GH;
    let wiped = 0;
    for (let s = 0; s <= steps; s++) {
      const px = x0 + ((x1 - x0) * s) / steps;
      const py = y0 + ((y1 - y0) * s) / steps;
      const gx0 = Math.max(0, Math.floor((px - radius) / cw + GW / 2));
      const gx1 = Math.min(GW - 1, Math.ceil((px + radius) / cw + GW / 2));
      const gy0 = Math.max(0, Math.floor((py - radius) / ch + GH / 2));
      const gy1 = Math.min(GH - 1, Math.ceil((py + radius) / ch + GH / 2));
      for (let gy = gy0; gy <= gy1; gy++) {
        const wy = (gy + 0.5 - GH / 2) * ch;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = (gx + 0.5 - GW / 2) * cw;
          const r = Math.hypot(wx - px, wy - py) / radius;
          if (r >= 1) continue;
          const i = gy * GW + gx;
          const keep = r < 0.6 ? 0 : (r - 0.6) / 0.4; // solid centre, soft rim
          wiped += d[i] * (1 - keep);
          d[i] *= keep;
        }
      }
    }
    if (wiped > 0) {
      this.dirty = true;
      // Drawing keeps the glass frozen: the melt clock restarts after each stroke.
      this.sinceBreath = Math.min(this.sinceBreath, 0);
    }
    // Water collects under the stroke and sometimes runs down as a drop.
    if (wiped > 0.5 && Math.random() < 0.12 && this.drips.length < 18) {
      const below = this.densityAt(x1, y1 - radius * 1.2, W, H);
      if (below > 0.25) this.drips.push({ x: x1 + rand(-radius * 0.5, radius * 0.5), y: y1 - radius * 0.9, vy: rand(20, 45), age: 0, dry: 0, wob: Math.random() * 10 });
    }
    return wiped;
  }

  clear() {
    this.dens.fill(0);
    this.drips = [];
    this.breathTime = 0;
    this.sinceBreath = 99;
    this.dirty = true;
    this.reseed();
  }

  dispose() {
    this.texture.dispose();
  }
}
