/**
 * Spell 3 — BLIZZARD BLAST
 *
 * Hands together → a swirling blue-white energy orb charges between them,
 * pulling snow inward. Hands spread fast → the orb detonates: flash, shockwave
 * ring, a radial explosion of thousands of flakes, frosty mist rolling across
 * the screen and frost creeping in from the edges. The flakes lose speed and
 * settle into gentle snowfall.
 */
import * as THREE from 'three';
import { createMistMaterial, createOrbMaterial, createRingMaterial } from '../effects/FrostShader';
import { MODE_ATTRACT, SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE } from '../effects/ParticleSystem';
import { clamp, damp, frostColor, rand } from '../utils/math';
import type { Vec2 } from '../types';
import type { SpellContext } from './types';

const quad = new THREE.PlaneGeometry(1, 1);

export class BlizzardBlastSpell {
  private orb: THREE.Mesh;
  private orbMat = createOrbMaterial();
  private ring: THREE.Mesh;
  private ringMat = createRingMaterial();
  private mist: THREE.Mesh;
  private mistMat = createMistMaterial();
  private charge = 0;
  private displayCharge = 0;
  private center: Vec2 = { x: 0, y: 0 };
  private blastT = -1;
  private mistT = -1;
  private gatherAcc = 0;
  /** Manual cast: charge automatically then blast. */
  private autoCharge = -1;
  private autoCenter: Vec2 = { x: 0, y: 0 };
  onCast?: () => void;

  constructor(scene: THREE.Scene) {
    this.orb = new THREE.Mesh(quad, this.orbMat);
    this.orb.renderOrder = 25;
    this.orb.visible = false;
    this.ring = new THREE.Mesh(quad, this.ringMat);
    this.ring.renderOrder = 24;
    this.ring.visible = false;
    this.mist = new THREE.Mesh(quad, this.mistMat);
    this.mist.renderOrder = 30;
    this.mist.visible = false;
    scene.add(this.orb, this.ring, this.mist);
  }

  /** Manual activation: charge an orb at a point for 0.7s, then blast. */
  castAt(p: Vec2) {
    if (this.autoCharge >= 0) return;
    this.autoCharge = 0;
    this.autoCenter = { ...p };
  }

  get busy() {
    return this.blastT >= 0 && this.blastT < 0.6;
  }

  blast(center: Vec2, power: number, ctx: SpellContext) {
    const ps = ctx.ps;
    this.center = { ...center };
    this.blastT = 0;
    this.mistT = 0;
    this.charge = 0;
    this.onCast?.();
    ctx.shake(14 * power);
    ctx.frost(1);
    ctx.snowBoost(1);

    // Release anything currently being pulled into the orb.
    for (let i = 0; i < ps.capacity; i++) {
      if (ps.alive[i] && ps.mode[i] === MODE_ATTRACT && Math.hypot(ps.tx[i] - center.x, ps.ty[i] - center.y) < 4) {
        const dx = ps.px[i] - center.x;
        const dy = ps.py[i] - center.y;
        const d = Math.hypot(dx, dy) || 1;
        ps.release(i, (dx / d) * 900, (dy / d) * 900, rand(1, 2));
      }
    }

    // The explosion: radial velocity with a heavy tail of fast flakes.
    const diag = Math.hypot(ctx.W, ctx.H);
    const n = Math.round(2400 * power * ps.quality);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const fast = Math.random();
      const speed = diag * (0.25 + Math.pow(fast, 0.6) * 1.35) * power;
      const big = Math.random() < 0.12;
      const shapeR = Math.random();
      ps.spawn({
        x: center.x + rand(-12, 12),
        y: center.y + rand(-12, 12),
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed * 0.85,
        life: rand(2.5, 6.5),
        size: big ? rand(12, 22) : rand(3, 10),
        color: frostColor(),
        alpha: big ? 0.9 : rand(0.55, 1),
        shape: shapeR < 0.3 ? SHAPE_FLAKE : shapeR < 0.45 ? SHAPE_SPARKLE : SHAPE_DOT,
        // High drag bleeds the explosion speed; then gravity + wobble = snowfall.
        drag: rand(1.6, 2.6),
        gravity: rand(25, 60),
        wobble: rand(20, 60),
        fadeIn: 0,
        twinkle: big ? 0.3 : 0.1,
      });
    }
  }

  update(dt: number, ctx: SpellContext) {
    const g = ctx.gestures;
    const ps = ctx.ps;

    // Charge source: gesture charge, or a manual/auto charge.
    let target = 0;
    let center: Vec2 | null = null;
    if (g.blizzardCharge > 0 && g.blizzardCenter) {
      target = g.blizzardCharge;
      center = g.blizzardCenter;
    }
    if (this.autoCharge >= 0) {
      this.autoCharge += dt;
      target = Math.max(target, clamp(this.autoCharge / 0.75));
      center = this.autoCenter;
      if (this.autoCharge >= 0.8) {
        this.autoCharge = -1;
        this.blast(this.autoCenter, 1, ctx);
        center = null;
        target = 0;
      }
    }
    if (g.blizzardTrigger) {
      this.blast(g.blizzardTrigger.center, g.blizzardTrigger.power, ctx);
      target = 0;
      center = null;
    }

    this.charge = target;
    this.displayCharge += (this.charge - this.displayCharge) * damp(10, dt);
    if (center) {
      this.center.x += (center.x - this.center.x) * damp(20, dt);
      this.center.y += (center.y - this.center.y) * damp(20, dt);
    }

    // --- Charging orb ---
    const dc = this.displayCharge;
    if (dc > 0.01 && this.blastT < 0) {
      this.orb.visible = true;
      const size = Math.min(ctx.W, ctx.H) * (0.08 + dc * 0.16) * (1 + Math.sin(ctx.time * 18) * 0.03 * dc);
      this.orb.scale.setScalar(size);
      this.orb.position.set(this.center.x, this.center.y, 0);
      this.orbMat.uniforms.uAlpha.value = clamp(dc * 1.6);
      this.orbMat.uniforms.uTime.value = ctx.time;
      // Light & particles gathering into the orb.
      this.gatherAcc += dt * 140 * dc * ps.quality;
      while (this.gatherAcc > 1) {
        this.gatherAcc -= 1;
        const a = Math.random() * Math.PI * 2;
        const r = size * rand(1.2, 3);
        ps.spawn({
          x: this.center.x + Math.cos(a) * r, y: this.center.y + Math.sin(a) * r,
          life: 0.55, size: rand(3, 8), color: frostColor(), alpha: 0.9,
          shape: Math.random() < 0.3 ? SHAPE_SPARKLE : SHAPE_DOT,
          mode: MODE_ATTRACT, tx: this.center.x, ty: this.center.y, k: 40, spin: 9, fadeIn: 0.1,
        });
      }
    } else if (this.blastT < 0) {
      this.orb.visible = false;
    }

    // --- Detonation: orb collapses into a flash, ring expands ---
    if (this.blastT >= 0) {
      this.blastT += dt;
      const t = this.blastT;
      const diag = Math.hypot(ctx.W, ctx.H);
      this.orb.visible = t < 0.25;
      if (this.orb.visible) {
        this.orb.scale.setScalar(Math.min(ctx.W, ctx.H) * (0.24 + t * 3));
        this.orbMat.uniforms.uAlpha.value = 1 - t / 0.25;
      }
      this.ring.visible = t < 0.9;
      const rp = clamp(t / 0.85);
      this.ring.position.set(this.center.x, this.center.y, 0);
      this.ring.scale.setScalar(diag * 2.2);
      this.ringMat.uniforms.uProgress.value = 1 - Math.pow(1 - rp, 3);
      this.ringMat.uniforms.uAlpha.value = (1 - rp) * 1.1;
      this.ringMat.uniforms.uTime.value = ctx.time;
      if (t > 1.2) this.blastT = -1;
    }

    // --- Mist rolling outward then thinning ---
    if (this.mistT >= 0) {
      this.mistT += dt;
      const t = this.mistT;
      this.mist.visible = true;
      this.mist.scale.set(ctx.W, ctx.H, 1);
      this.mist.position.set(0, 0, 0);
      const u = this.mistMat.uniforms;
      u.uRes.value.set(ctx.W, ctx.H);
      u.uCenter.value.set(this.center.x / ctx.W + 0.5, this.center.y / ctx.H + 0.5);
      u.uRadius.value = 0.1 + (1 - Math.exp(-t * 2.2)) * 2.2;
      // Peak opacity is capped so the user stays visible through the storm.
      u.uAlpha.value = clamp(t / 0.25) * 0.62 * Math.exp(-Math.max(0, t - 0.5) * 0.65);
      u.uFlash.value = Math.max(0, 1 - t / 0.18);
      u.uTime.value = ctx.time;
      if (t > 6) {
        this.mistT = -1;
        this.mist.visible = false;
      }
    }
  }

  clear() {
    this.blastT = -1;
    this.mistT = -1;
    this.autoCharge = -1;
    this.charge = this.displayCharge = 0;
    this.orb.visible = this.ring.visible = this.mist.visible = false;
  }

  dispose() {
    this.orbMat.dispose();
    this.ringMat.dispose();
    this.mistMat.dispose();
  }
}
