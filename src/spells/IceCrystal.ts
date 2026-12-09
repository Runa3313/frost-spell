/**
 * Spell 1 — ICE CRYSTAL
 *
 * Pointing finger (or mouse press) → ice particles gather at the fingertip →
 * a procedural dendritic crystal grows outward from the tip, following the
 * finger. Holding still keeps it growing; moving leaves a trail of small
 * crystals. Releasing leaves the crystal hanging in the air until it shatters
 * into glittering snow.
 */
import * as THREE from 'three';
import { generateCrystal, type CrystalData } from '../effects/CrystalGeometry';
import { createCrystalMaterial, createGlowMaterial, createPlateMaterial } from '../effects/FrostShader';
import { SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE } from '../effects/ParticleSystem';
import { gatherRing, sparkle } from '../effects/SnowParticles';
import { clamp, damp, easeOutCubic, frostColor, rand } from '../utils/math';
import type { SpellContext } from './types';

const quad = new THREE.PlaneGeometry(1, 1);

type Phase = 'grow' | 'linger' | 'shatter';

class Crystal {
  group = new THREE.Group();
  private mat = createCrystalMaterial();
  private plateMat = createPlateMaterial();
  private raysMat = createGlowMaterial(1);
  private rays: THREE.Mesh;
  private plate: THREE.Mesh;
  grow = 0;
  growRate: number;
  alpha = 1;
  phase: Phase = 'grow';
  age = 0;
  lingerTime = 0;
  spin: number;
  scale = 1;
  targetScale = 1;
  vx = 0;
  vy = 0;
  sparkAcc = 0;

  constructor(
    public data: CrystalData,
    public size: number,
    public owned: boolean,
    public isTrail: boolean,
  ) {
    const mesh = new THREE.Mesh(data.geometry, this.mat);
    this.plate = new THREE.Mesh(quad, this.plateMat);
    this.plate.scale.setScalar(2.2);
    this.rays = new THREE.Mesh(quad, this.raysMat);
    this.rays.scale.setScalar(isTrail ? 2.4 : 4.2);
    this.raysMat.uniforms.uRays.value = isTrail ? 0.4 : 1;
    this.raysMat.uniforms.uAlpha.value = 0;
    this.raysMat.uniforms.uCore.value = 0.45;
    this.group.add(this.rays, mesh, this.plate);
    this.group.renderOrder = 10;
    this.growRate = isTrail ? rand(1.6, 2.4) : 0.32;
    this.spin = rand(-0.25, 0.25) * (isTrail ? 2 : 0.4);
    this.group.rotation.z = Math.random() * Math.PI;
    this.group.scale.setScalar(size);
  }

  update(dt: number, time: number) {
    this.age += dt;
    this.grow = Math.min(1, this.grow + this.growRate * dt);
    this.scale += (this.targetScale - this.scale) * damp(2.5, dt);
    this.group.scale.setScalar(this.size * this.scale * (0.55 + 0.45 * easeOutCubic(this.grow)));
    this.group.rotation.z += this.spin * dt;
    this.group.position.x += this.vx * dt;
    this.group.position.y += this.vy * dt;

    const g = easeOutCubic(this.grow);
    this.mat.uniforms.uGrow.value = g;
    this.mat.uniforms.uAlpha.value = this.alpha;
    this.mat.uniforms.uTime.value = time;
    this.plateMat.uniforms.uGrow.value = g;
    this.plateMat.uniforms.uAlpha.value = this.alpha;
    this.plateMat.uniforms.uTime.value = time;
    // Light rays bloom as the crystal matures, pulsing gently.
    this.raysMat.uniforms.uAlpha.value = this.alpha * clamp(g * 1.3) * (0.55 + 0.15 * Math.sin(time * 2.1 + this.age)) * (this.isTrail ? 0.5 : 0.85);
    this.raysMat.uniforms.uTime.value = time + this.age;
  }

  /** World position of a local crystal point. */
  worldPoint(p: { x: number; y: number }, out: THREE.Vector3) {
    out.set(p.x, p.y, 0);
    return this.group.localToWorld(out);
  }

  dispose() {
    if (this.owned) this.data.geometry.dispose();
    this.mat.dispose();
    this.plateMat.dispose();
    this.raysMat.dispose();
  }
}

interface Attachment {
  crystal: Crystal | null;
  gatherIds: number[];
  gatherTime: number;
  lastTrail: { x: number; y: number };
  still: number;
  tip: { x: number; y: number };
  seen: boolean;
  startedAt: number;
  fromPointer: boolean;
  /** Manual casts detach as soon as their crystal exists. */
  oneShot: boolean;
}

const MAX_CRYSTALS = 40;
const GATHER_DURATION = 0.38;

export class IceCrystalSpell {
  private crystals: Crystal[] = [];
  private attached = new Map<string, Attachment>();
  private trailVariants: CrystalData[] = [];
  private tmp = new THREE.Vector3();
  private root = new THREE.Group();
  onCast?: () => void;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    // Pre-build a few small crystal shapes so trail crystals don't build geometry every time.
    for (let i = 0; i < 6; i++) this.trailVariants.push(generateCrystal({ seed: 1000 + i * 77, detail: 0 }));
  }

  /** Begin (or continue) an attached crystal at a fingertip. */
  private touch(id: string, x: number, y: number, ctx: SpellContext, fromPointer: boolean) {
    let a = this.attached.get(id);
    if (!a) {
      a = {
        crystal: null,
        gatherIds: gatherRing(ctx.ps, x, y, 46, 50, 140, { spin: 6, life: GATHER_DURATION + 0.35 }),
        gatherTime: 0,
        lastTrail: { x, y },
        still: 0,
        tip: { x, y },
        seen: true,
        startedAt: ctx.time,
        fromPointer,
        oneShot: false,
      };
      this.attached.set(id, a);
    }
    a.seen = true;
    a.tip.x = x;
    a.tip.y = y;
    return a;
  }

  /** Manual activation: a full crystal at the given point. */
  castAt(x: number, y: number, ctx: SpellContext) {
    const id = `manual-${ctx.time}`;
    const a = this.touch(id, x, y, ctx, true);
    a.oneShot = true;
  }

  update(dt: number, ctx: SpellContext) {
    const { ps } = ctx;
    for (const a of this.attached.values()) {
      if (!a.oneShot) a.seen = false;
    }

    // Inputs: pointing fingertips + mouse press (when crystal or auto mode).
    for (const p of ctx.gestures.pointers) this.touch(`hand-${p.id}`, p.tip.x, p.tip.y, ctx, false);
    const allowPointer = ctx.selected === null || ctx.selected === 'crystal';
    if (ctx.pointer.down && allowPointer && !ctx.pointer.consumed) this.touch('mouse', ctx.pointer.x, ctx.pointer.y, ctx, true);

    for (const [id, a] of this.attached) {
      const oneShot = a.oneShot;
      // Keep gathering particles pulled to the moving fingertip.
      for (const pid of a.gatherIds) {
        if (ps.alive[pid]) {
          ps.tx[pid] = a.tip.x;
          ps.ty[pid] = a.tip.y;
        }
      }
      a.gatherTime += dt;

      if (!a.crystal && a.gatherTime >= GATHER_DURATION) {
        // Spawn the main crystal: generated fresh with a random seed so every crystal is unique.
        const data = generateCrystal({ seed: (Math.random() * 1e9) | 0, detail: 1 });
        const base = Math.min(ctx.W, ctx.H) * (oneShot ? 0.14 : 0.1);
        const c = new Crystal(data, base, true, false);
        c.group.position.set(a.tip.x, a.tip.y, 0);
        this.add(c);
        a.crystal = c;
        this.onCast?.();
        // flash of light at birth
        for (let i = 0; i < 14 * ps.quality; i++) sparkle(ps, a.tip.x, a.tip.y, rand(-120, 120), rand(-120, 120), 9, 0.7);
      }

      const c = a.crystal;
      if (!a.seen && !c && a.fromPointer) {
        // A quick tap released before the crystal formed: let it finish as a one-shot crystal.
        a.oneShot = true;
        a.seen = true;
        continue;
      }
      if (!a.seen || (oneShot && c)) {
        // Finger released / stopped pointing → detach.
        if (c) {
          c.phase = 'linger';
          c.growRate = Math.max(c.growRate, 0.5);
          c.lingerTime = 0;
        }
        for (const pid of a.gatherIds) if (ps.alive[pid]) ps.release(pid, rand(-60, 60), rand(-60, 60), 0.4);
        this.attached.delete(id);
        continue;
      }
      if (!c) continue;

      // Follow the fingertip smoothly.
      const pos = c.group.position;
      const dx = a.tip.x - pos.x;
      const dy = a.tip.y - pos.y;
      const moved = Math.hypot(a.tip.x - a.lastTrail.x, a.tip.y - a.lastTrail.y);
      pos.x += dx * damp(18, dt);
      pos.y += dy * damp(18, dt);

      const speed = Math.hypot(dx, dy) / Math.max(dt, 1e-3);
      if (speed < 90) {
        // Holding still: keep growing larger for a few seconds.
        a.still += dt;
        c.growRate = 0.38;
        c.targetScale = 1 + Math.min(a.still, 3.2) * 0.28;
      } else {
        a.still = Math.max(0, a.still - dt * 2);
        c.growRate = 0.14;
      }

      // Moving: leave a trail of small crystals along the path.
      if (moved > Math.max(30, ctx.H * 0.04)) {
        this.spawnTrail(a.lastTrail.x + (a.tip.x - a.lastTrail.x) * 0.5, a.lastTrail.y + (a.tip.y - a.lastTrail.y) * 0.5, ctx);
        a.lastTrail.x = a.tip.x;
        a.lastTrail.y = a.tip.y;
      }
    }

    // --- Update every crystal ---
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      c.update(dt, ctx.time);

      // Sparkles twinkling at the branch tips.
      c.sparkAcc += dt * (c.isTrail ? 3 : 18) * c.grow * ps.quality;
      while (c.sparkAcc > 1) {
        c.sparkAcc -= 1;
        const tip = c.data.tips[(Math.random() * c.data.tips.length) | 0];
        const w = c.worldPoint(tip, this.tmp);
        ps.spawn({
          x: w.x, y: w.y, vx: rand(-15, 15), vy: rand(-10, 25),
          life: rand(0.4, 0.9), size: rand(4, c.isTrail ? 7 : 12), color: frostColor(),
          shape: SHAPE_SPARKLE, drag: 2, twinkle: 0.9,
        });
      }

      if (c.phase === 'linger') {
        c.lingerTime += dt;
        c.vy = c.isTrail ? -12 : -4;
        const hold = c.isTrail ? 1.4 : 2.6;
        if (c.lingerTime > hold) {
          c.phase = 'shatter';
          this.shatter(c, ctx, c.isTrail ? 10 : 70);
        }
      } else if (c.phase === 'shatter') {
        c.alpha -= dt * 2.8;
        c.targetScale = 1.15;
        if (c.alpha <= 0) {
          this.root.remove(c.group);
          c.dispose();
          this.crystals.splice(i, 1);
        }
      }
    }
  }

  private spawnTrail(x: number, y: number, ctx: SpellContext) {
    if (this.crystals.length >= MAX_CRYSTALS) {
      const old = this.crystals.find((c) => c.isTrail && c.phase !== 'shatter');
      if (old) {
        old.phase = 'shatter';
        old.alpha = Math.min(old.alpha, 0.6);
      } else return;
    }
    const data = this.trailVariants[(Math.random() * this.trailVariants.length) | 0];
    const size = Math.min(ctx.W, ctx.H) * rand(0.022, 0.04);
    const c = new Crystal(data, size, false, true);
    c.group.position.set(x + rand(-8, 8), y + rand(-8, 8), 0);
    c.phase = 'linger';
    c.vx = rand(-10, 10);
    this.add(c);
    for (let i = 0; i < 3; i++) sparkle(ctx.ps, x, y, rand(-40, 40), rand(-20, 40), 6, 0.8);
  }

  private add(c: Crystal) {
    this.crystals.push(c);
    this.root.add(c.group);
  }

  /** Break a crystal into glittering snow particles sampled along its arms. */
  private shatter(c: Crystal, ctx: SpellContext, count: number) {
    const ps = ctx.ps;
    const n = Math.round(count * ps.quality);
    const cx = c.group.position.x;
    const cy = c.group.position.y;
    for (let i = 0; i < n; i++) {
      const s = c.data.samples[(Math.random() * c.data.samples.length) | 0];
      const w = c.worldPoint(s, this.tmp);
      const dx = w.x - cx;
      const dy = w.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const sp = rand(40, 180);
      ps.spawn({
        x: w.x, y: w.y, vx: (dx / d) * sp, vy: (dy / d) * sp + 20,
        life: rand(1.2, 2.6), size: rand(3, 9), color: frostColor(),
        shape: Math.random() < 0.3 ? SHAPE_FLAKE : Math.random() < 0.5 ? SHAPE_SPARKLE : SHAPE_DOT,
        drag: 1.8, gravity: 60, wobble: 40, twinkle: 0.5,
      });
    }
  }

  /** Number of crystals currently attached to a finger (for status UI). */
  get activeAttachments() {
    return this.attached.size;
  }

  clear(ctx?: SpellContext) {
    for (const c of this.crystals) {
      if (ctx) this.shatter(c, ctx, c.isTrail ? 4 : 30);
      this.root.remove(c.group);
      c.dispose();
    }
    this.crystals = [];
    this.attached.clear();
  }

  dispose() {
    this.clear();
    this.trailVariants.forEach((d) => d.geometry.dispose());
  }
}

